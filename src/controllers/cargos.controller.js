const pool = require('../config/db');

// Obtener cargos con historial de parcialidades (con aislamiento RBAC/Anti-IDOR)
async function obtenerCargos(req, res) {
  try {
    const esAdmin = req.user.rol === 'ADMIN';
    const filtroUsuario = esAdmin && req.query.id_usuario ? Number(req.query.id_usuario) : null;
    const filtroEstatus = req.query.estatus || null;

    const condiciones = [];
    const valores = [];

    if (!esAdmin) {
      valores.push(req.user.id_usuario);
      condiciones.push(`c.id_usuario = $${valores.length}`);
    } else if (filtroUsuario) {
      valores.push(filtroUsuario);
      condiciones.push(`c.id_usuario = $${valores.length}`);
    }

    if (filtroEstatus) {
      valores.push(filtroEstatus);
      condiciones.push(`c.estatus = $${valores.length}`);
    }

    const whereClause = condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';

    const query = `
      SELECT
        c.*,
        u.numero_socio,
        u.nombre_completo AS nombre_socio,
        COALESCE(
          json_agg(
            json_build_object(
              'id_detalle', dp.id_detalle,
              'id_pago', p.id_pago,
              'fecha_pago', p.fecha_pago,
              'monto_abonado', dp.monto_abonado,
              'metodo_pago', p.metodo_pago,
              'referencia', p.referencia
            ) ORDER BY p.fecha_pago ASC
          ) FILTER (WHERE dp.id_detalle IS NOT NULL),
          '[]'
        ) AS historial_abonos
      FROM cargos c
      INNER JOIN usuarios u ON c.id_usuario = u.id_usuario
      LEFT JOIN detalle_pagos dp ON c.id_cargo = dp.id_cargo
      LEFT JOIN pagos p ON dp.id_pago = p.id_pago
      ${whereClause}
      GROUP BY c.id_cargo, u.numero_socio, u.nombre_completo
      ORDER BY c.fecha_emision DESC, c.id_cargo DESC
    `;

    const result = await pool.query(query, valores);
    res.json(result.rows);
  } catch (error) {
    console.error('Error al obtener cargos:', error);
    res.status(500).json({ error: 'Error al consultar los cargos.' });
  }
}

// Endpoint explícito por miembro (protegido contra IDOR)
async function obtenerCargosPorMiembro(req, res) {
  const id_usuario = Number(req.params.id_usuario);
  try {
    const query = `
      SELECT
        c.*,
        COALESCE(
          json_agg(
            json_build_object(
              'id_detalle', dp.id_detalle,
              'id_pago', p.id_pago,
              'fecha_pago', p.fecha_pago,
              'monto_abonado', dp.monto_abonado,
              'metodo_pago', p.metodo_pago,
              'referencia', p.referencia
            ) ORDER BY p.fecha_pago ASC
          ) FILTER (WHERE dp.id_detalle IS NOT NULL),
          '[]'
        ) AS historial_abonos
      FROM cargos c
      LEFT JOIN detalle_pagos dp ON c.id_cargo = dp.id_cargo
      LEFT JOIN pagos p ON dp.id_pago = p.id_pago
      WHERE c.id_usuario = $1
      GROUP BY c.id_cargo
      ORDER BY c.fecha_emision DESC, c.id_cargo DESC
    `;
    const result = await pool.query(query, [id_usuario]);
    res.json(result.rows);
  } catch (error) {
    console.error('Error al obtener cargos por miembro:', error);
    res.status(500).json({ error: 'Error al consultar estado de cuenta del socio.' });
  }
}

// Generar cuota mensual ordinaria (individual o masiva para socios activos)
async function generarCuotaMensual(req, res) {
  const { periodo_mes, periodo_anio, id_usuario, fecha_vencimiento } = req.body;
  const mes = Number(periodo_mes);
  const anio = Number(periodo_anio);

  if (!mes || mes < 1 || mes > 12 || !anio) {
    return res.status(400).json({ error: 'Debe especificar un mes (1-12) y año válidos.' });
  }

  const nombresMeses = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ];
  const concepto = `Cuota Ordinaria ${nombresMeses[mes - 1]} ${anio}`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let sociosQuery = "SELECT id_usuario, nombre_completo, cuota_mensual_base FROM usuarios WHERE rol = 'MIEMBRO' AND activo = TRUE AND cuota_mensual_base > 0";
    const params = [];

    if (id_usuario) {
      params.push(Number(id_usuario));
      sociosQuery += ' AND id_usuario = $1';
    }

    const sociosRes = await client.query(sociosQuery, params);
    if (sociosRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'No se encontraron socios activos con cuota mensual configurada.' });
    }

    let generados = 0;
    let omitidos = 0;

    for (const socio of sociosRes.rows) {
      // Evitar duplicar la cuota mensual del mismo mes/año para el mismo socio
      const existe = await client.query(
        `SELECT id_cargo FROM cargos
         WHERE id_usuario = $1 AND tipo_cargo = 'CUOTA_MENSUAL' AND periodo_mes = $2 AND periodo_anio = $3`,
        [socio.id_usuario, mes, anio]
      );

      if (existe.rows.length > 0) {
        omitidos++;
        continue;
      }

      const monto = Number(socio.cuota_mensual_base);
      await client.query(
        `INSERT INTO cargos
          (id_usuario, tipo_cargo, concepto, periodo_mes, periodo_anio, monto_total, monto_pagado, saldo_pendiente, estatus, fecha_emision, fecha_vencimiento)
         VALUES ($1, 'CUOTA_MENSUAL', $2, $3, $4, $5, 0.00, $5, 'PENDIENTE', CURRENT_DATE, $6)`,
        [socio.id_usuario, concepto, mes, anio, monto, fecha_vencimiento || null]
      );
      generados++;
    }

    await client.query('COMMIT');
    res.status(201).json({
      mensaje: `Proceso completado: ${generados} cuota(s) generada(s), ${omitidos} omitida(s) por ya existir en ese periodo.`,
      generados,
      omitidos,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al generar cuotas mensuales:', error);
    res.status(500).json({ error: 'Error transaccional al generar cuotas mensuales.' });
  } finally {
    client.release();
  }
}

// Emitir cargo extraordinario (individual o a todo el padrón activo)
async function crearCargoExtraordinario(req, res) {
  const { id_usuario, aplicar_a_todos, concepto, monto_total, fecha_vencimiento } = req.body;
  const monto = Number(monto_total);

  if (!concepto || !monto || monto <= 0) {
    return res.status(400).json({ error: 'Concepto y monto mayor a 0 son obligatorios.' });
  }

  if (!aplicar_a_todos && !id_usuario) {
    return res.status(400).json({ error: 'Seleccione un miembro o marque aplicar a todo el padrón.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let destinatarios = [];
    if (aplicar_a_todos) {
      const resSocios = await client.query(
        "SELECT id_usuario FROM usuarios WHERE rol = 'MIEMBRO' AND activo = TRUE"
      );
      destinatarios = resSocios.rows.map((r) => r.id_usuario);
    } else {
      const resSocio = await client.query(
        "SELECT id_usuario FROM usuarios WHERE id_usuario = $1 AND rol = 'MIEMBRO'",
        [Number(id_usuario)]
      );
      if (resSocio.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'El miembro seleccionado no existe.' });
      }
      destinatarios = [Number(id_usuario)];
    }

    for (const uid of destinatarios) {
      await client.query(
        `INSERT INTO cargos
          (id_usuario, tipo_cargo, concepto, periodo_mes, periodo_anio, monto_total, monto_pagado, saldo_pendiente, estatus, fecha_emision, fecha_vencimiento)
         VALUES ($1, 'EXTRAORDINARIO', $2, NULL, NULL, $3, 0.00, $3, 'PENDIENTE', CURRENT_DATE, $4)`,
        [uid, concepto.trim(), monto, fecha_vencimiento || null]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({
      mensaje: `Cargo extraordinario emitido exitosamente a ${destinatarios.length} miembro(s).`,
      total_asignados: destinatarios.length,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al crear cargo extraordinario:', error);
    res.status(500).json({ error: 'Error transaccional al emitir cargo extraordinario.' });
  } finally {
    client.release();
  }
}

module.exports = {
  obtenerCargos,
  obtenerCargosPorMiembro,
  generarCuotaMensual,
  crearCargoExtraordinario,
};