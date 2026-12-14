const pool = require('../config/db');

// Métricas globales del tablero administrativo
async function obtenerResumenGlobal(req, res) {
  try {
    const query = `
      SELECT
        COALESCE((SELECT SUM(monto_total_recibido) FROM pagos), 0) AS total_recaudado,
        COALESCE((SELECT SUM(monto) FROM egresos), 0) AS total_gastado,
        COALESCE((SELECT SUM(monto_total_recibido) FROM pagos), 0) -
        COALESCE((SELECT SUM(monto) FROM egresos), 0) AS saldo_neto_disponible,
        COALESCE((SELECT SUM(saldo_pendiente) FROM cargos WHERE estatus IN ('PENDIENTE', 'PARCIAL')), 0) AS cartera_pendiente,
        (SELECT COUNT(*) FROM usuarios WHERE rol = 'MIEMBRO' AND activo = TRUE) AS socios_activos
    `;
    const result = await pool.query(query);
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error en resumen global:', error);
    res.status(500).json({ error: 'Error al calcular el resumen financiero.' });
  }
}

// Corte de Caja por Rango de Fechas [Fecha X, Fecha Y] + Deudores del periodo
async function generarCorteCaja(req, res) {
  const { fecha_inicio, fecha_fin } = req.query;

  if (!fecha_inicio || !fecha_fin) {
    return res.status(400).json({ error: 'Debe proporcionar fecha_inicio y fecha_fin (YYYY-MM-DD).' });
  }

  if (fecha_inicio > fecha_fin) {
    return res.status(400).json({ error: 'La fecha inicial no puede ser posterior a la fecha final.' });
  }

  try {
    // 1. Saldo Inicial Acumulado (Previo a Fecha X)
    const saldoInicialRes = await pool.query(
      `SELECT
        COALESCE((SELECT SUM(monto_total_recibido) FROM pagos WHERE fecha_pago::date < $1::date), 0) -
        COALESCE((SELECT SUM(monto) FROM egresos WHERE fecha_egreso::date < $1::date), 0) AS saldo_inicial`,
      [fecha_inicio]
    );
    const saldoInicial = Number(saldoInicialRes.rows[0].saldo_inicial);

    // 2. Ingresos detallados del periodo [Fecha X, Fecha Y]
    const ingresosRes = await pool.query(
      `SELECT
        p.id_pago,
        p.fecha_pago,
        u.numero_socio,
        u.nombre_completo AS miembro,
        p.metodo_pago,
        p.referencia,
        p.monto_total_recibido,
        STRING_AGG(c.concepto || ' ($' || dp.monto_abonado || ')', ', ') AS conceptos_cubiertos
      FROM pagos p
      INNER JOIN usuarios u ON p.id_usuario = u.id_usuario
      LEFT JOIN detalle_pagos dp ON p.id_pago = dp.id_pago
      LEFT JOIN cargos c ON dp.id_cargo = c.id_cargo
      WHERE p.fecha_pago::date BETWEEN $1::date AND $2::date
      GROUP BY p.id_pago, p.fecha_pago, u.numero_socio, u.nombre_completo, p.metodo_pago, p.referencia, p.monto_total_recibido
      ORDER BY p.fecha_pago ASC`,
      [fecha_inicio, fecha_fin]
    );

    const totalIngresosPeriodo = ingresosRes.rows.reduce(
      (acc, row) => Number((acc + Number(row.monto_total_recibido)).toFixed(2)),
      0
    );

    // 3. Egresos detallados del periodo [Fecha X, Fecha Y]
    const egresosRes = await pool.query(
      `SELECT
        e.id_egreso,
        e.fecha_egreso,
        e.concepto,
        e.categoria,
        e.comprobante_ref,
        e.monto,
        u.nombre_completo AS registrado_por
      FROM egresos e
      INNER JOIN usuarios u ON e.registrado_por = u.id_usuario
      WHERE e.fecha_egreso::date BETWEEN $1::date AND $2::date
      ORDER BY e.fecha_egreso ASC`,
      [fecha_inicio, fecha_fin]
    );

    const totalEgresosPeriodo = egresosRes.rows.reduce(
      (acc, row) => Number((acc + Number(row.monto)).toFixed(2)),
      0
    );

    // 4. Deudores del Periodo (Cargos emitidos en el rango con saldo insoluto)
    const deudoresRes = await pool.query(
      `SELECT
        c.id_cargo,
        c.fecha_emision,
        c.fecha_vencimiento,
        u.numero_socio,
        u.nombre_completo AS miembro,
        u.correo,
        c.tipo_cargo,
        c.concepto,
        c.monto_total,
        c.monto_pagado,
        c.saldo_pendiente,
        c.estatus
      FROM cargos c
      INNER JOIN usuarios u ON c.id_usuario = u.id_usuario
      WHERE c.fecha_emision BETWEEN $1::date AND $2::date
        AND c.estatus IN ('PENDIENTE', 'PARCIAL')
      ORDER BY u.numero_socio ASC, c.fecha_emision ASC`,
      [fecha_inicio, fecha_fin]
    );

    const totalAdeudoPeriodo = deudoresRes.rows.reduce(
      (acc, row) => Number((acc + Number(row.saldo_pendiente)).toFixed(2)),
      0
    );

    // 5. Flujo Neto del Periodo y Saldo Final al Corte
    const flujoNetoPeriodo = Number((totalIngresosPeriodo - totalEgresosPeriodo).toFixed(2));
    const saldoFinalCaja = Number((saldoInicial + flujoNetoPeriodo).toFixed(2));

    res.json({
      rango: { fecha_inicio, fecha_fin },
      resumen: {
        saldo_inicial: saldoInicial,
        total_ingresos_periodo: totalIngresosPeriodo,
        total_egresos_periodo: totalEgresosPeriodo,
        flujo_neto_periodo: flujoNetoPeriodo,
        saldo_final_caja: saldoFinalCaja,
        total_adeudo_periodo: totalAdeudoPeriodo,
      },
      ingresos: ingresosRes.rows,
      egresos: egresosRes.rows,
      deudores: deudoresRes.rows,
    });
  } catch (error) {
    console.error('Error al generar corte de caja:', error);
    res.status(500).json({ error: 'Error al calcular el corte de caja.' });
  }
}

module.exports = { obtenerResumenGlobal, generarCorteCaja };