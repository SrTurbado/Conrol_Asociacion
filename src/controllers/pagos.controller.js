const pool = require('../config/db');

// Listar recibos de pago (aislamiento por rol)
async function listarPagos(req, res) {
  try {
    const esAdmin = req.user.rol === 'ADMIN';
    const valores = [];
    let whereClause = '';

    if (!esAdmin) {
      valores.push(req.user.id_usuario);
      whereClause = 'WHERE p.id_usuario = $1';
    } else if (req.query.id_usuario) {
      valores.push(Number(req.query.id_usuario));
      whereClause = 'WHERE p.id_usuario = $1';
    }

    const query = `
      SELECT
        p.id_pago,
        p.id_usuario,
        u.numero_socio,
        u.nombre_completo AS nombre_socio,
        adm.nombre_completo AS registrado_por_nombre,
        p.fecha_pago,
        p.monto_total_recibido,
        p.metodo_pago,
        p.referencia,
        COALESCE(
          json_agg(
            json_build_object(
              'id_detalle', dp.id_detalle,
              'id_cargo', c.id_cargo,
              'concepto', c.concepto,
              'tipo_cargo', c.tipo_cargo,
              'monto_abonado', dp.monto_abonado
            )
          ) FILTER (WHERE dp.id_detalle IS NOT NULL),
          '[]'
        ) AS detalles
      FROM pagos p
      INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
      INNER JOIN usuarios adm ON p.registrado_por = adm.id_usuario
      LEFT JOIN detalle_pagos dp ON p.id_pago = dp.id_pago
      LEFT JOIN cargos c ON dp.id_cargo = c.id_cargo
      ${whereClause}
      GROUP BY p.id_pago, u.numero_socio, u.nombre_completo, adm.nombre_completo
      ORDER BY p.fecha_pago DESC, p.id_pago DESC
    `;

    const result = await pool.query(query, valores);
    res.json(result.rows);
  } catch (error) {
    console.error('Error al listar pagos:', error);
    res.status(500).json({ error: 'Error al consultar historial de pagos.' });
  }
}

// Registrar pago completo o parcialidades (Transacción ACID estricta)
async function registrarPago(req, res) {
  const { id_usuario, metodo_pago, referencia, abonos } = req.body;
  const metodosValidos = ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'];

  if (!id_usuario || !metodosValidos.includes(metodo_pago) || !Array.isArray(abonos) || abonos.length === 0) {
    return res.status(400).json({
      error: 'Datos incompletos: se requiere miembro, método de pago válido y al menos un cargo a abonar.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let montoTotalRecibido = 0;
    const abonosValidados = [];

    for (const item of abonos) {
      const idCargo = Number(item.id_cargo);
      const montoAbonado = Number(Number(item.monto_abonado).toFixed(2));

      if (!idCargo || isNaN(montoAbonado) || montoAbonado <= 0) {
        throw { status: 400, message: 'Cada parcialidad debe tener un monto mayor a $0.00.' };
      }

      // Bloqueo de fila FOR UPDATE para garantizar integridad ACID ante concurrencia
      const cargoRes = await client.query(
        'SELECT id_cargo, id_usuario, concepto, monto_total, monto_pagado, saldo_pendiente, estatus FROM cargos WHERE id_cargo = $1 FOR UPDATE',
        [idCargo]
      );

      if (cargoRes.rows.length === 0) {
        throw { status: 404, message: `El cargo #${idCargo} no existe.` };
      }

      const cargo = cargoRes.rows[0];
      if (cargo.id_usuario !== Number(id_usuario)) {
        throw { status: 400, message: `El cargo "${cargo.concepto}" no pertenece al miembro seleccionado.` };
      }

      if (cargo.estatus === 'LIQUIDADO' || Number(cargo.saldo_pendiente) <= 0) {
        throw { status: 400, message: `El cargo "${cargo.concepto}" ya se encuentra LIQUIDADO.` };
      }

      const saldoActual = Number(cargo.saldo_pendiente);
      if (montoAbonado > saldoActual) {
        throw {
          status: 400,
          message: `El abono ($${montoAbonado.toFixed(2)}) excede el saldo insoluto ($${saldoActual.toFixed(2)}) del cargo "${cargo.concepto}".`,
        };
      }

      const nuevoMontoPagado = Number((Number(cargo.monto_pagado) + montoAbonado).toFixed(2));
      const nuevoSaldoPendiente = Number((Number(cargo.monto_total) - nuevoMontoPagado).toFixed(2));
      const nuevoEstatus = nuevoSaldoPendiente === 0 ? 'LIQUIDADO' : 'PARCIAL';

      montoTotalRecibido = Number((montoTotalRecibido + montoAbonado).toFixed(2));
      abonosValidados.push({
        id_cargo: idCargo,
        monto_abonado: montoAbonado,
        nuevoMontoPagado,
        nuevoSaldoPendiente,
        nuevoEstatus,
      });
    }

    // 1. Insertar encabezado en pagos
    const pagoRes = await client.query(
      `INSERT INTO pagos (id_usuario, registrado_por, fecha_pago, monto_total_recibido, metodo_pago, referencia)
       VALUES ($1, $2, CURRENT_TIMESTAMP, $3, $4, $5)
       RETURNING id_pago, fecha_pago, monto_total_recibido`,
      [Number(id_usuario), req.user.id_usuario, montoTotalRecibido, metodo_pago, referencia ? referencia.trim() : null]
    );

    const nuevoPago = pagoRes.rows[0];

    // 2. Insertar detalle_pagos y recalcular cargos
    for (const ab of abonosValidados) {
      await client.query(
        'INSERT INTO detalle_pagos (id_pago, id_cargo, monto_abonado) VALUES ($1, $2, $3)',
        [nuevoPago.id_pago, ab.id_cargo, ab.monto_abonado]
      );

      await client.query(
        `UPDATE cargos
         SET monto_pagado = $1, saldo_pendiente = $2, estatus = $3
         WHERE id_cargo = $4`,
        [ab.nuevoMontoPagado, ab.nuevoSaldoPendiente, ab.nuevoEstatus, ab.id_cargo]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({
      mensaje: 'Pago registrado y saldos recalculados correctamente.',
      recibo: nuevoPago,
      detalle_actualizado: abonosValidados,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.status) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error en transacción de pago:', error);
    res.status(500).json({ error: 'Error interno al procesar el pago.' });
  } finally {
    client.release();
  }
}

module.exports = { listarPagos, registrarPago };