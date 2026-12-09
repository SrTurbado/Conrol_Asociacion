const pool = require('../config/db');

async function listarEgresos(req, res) {
  try {
    const result = await pool.query(`
      SELECT
        e.id_egreso,
        e.concepto,
        e.categoria,
        e.monto,
        e.fecha_egreso,
        e.comprobante_ref,
        u.nombre_completo AS registrado_por_nombre
      FROM egresos e
      INNER JOIN usuarios u ON e.registrado_por = u.id_usuario
      ORDER BY e.fecha_egreso DESC, e.id_egreso DESC
    `);
    res.json(result.rows);
  } catch (error) {
    console.error('Error al listar egresos:', error);
    res.status(500).json({ error: 'Error al consultar egresos.' });
  }
}

async function registrarEgreso(req, res) {
  const { concepto, categoria, monto, fecha_egreso, comprobante_ref } = req.body;
  const montoNum = Number(Number(monto).toFixed(2));

  if (!concepto || !categoria || isNaN(montoNum) || montoNum <= 0) {
    return res.status(400).json({ error: 'Concepto, categoría y monto mayor a $0.00 son obligatorios.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Verificar fondo disponible acumulado antes de descontar el gasto
    const fondoRes = await client.query(`
      SELECT
        COALESCE((SELECT SUM(monto_total_recibido) FROM pagos), 0) -
        COALESCE((SELECT SUM(monto) FROM egresos), 0) AS saldo_disponible
    `);
    const saldoDisponible = Number(fondoRes.rows[0].saldo_disponible);

    if (montoNum > saldoDisponible) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `Fondo insuficiente en caja ($${saldoDisponible.toFixed(2)} disponibles) para cubrir un egreso de $${montoNum.toFixed(2)}.`,
      });
    }

    const insertRes = await client.query(
      `INSERT INTO egresos (registrado_por, concepto, categoria, monto, fecha_egreso, comprobante_ref)
       VALUES ($1, $2, $3, $4, COALESCE($5::timestamp, CURRENT_TIMESTAMP), $6)
       RETURNING *`,
      [
        req.user.id_usuario,
        concepto.trim(),
        categoria.trim(),
        montoNum,
        fecha_egreso || null,
        comprobante_ref ? comprobante_ref.trim() : null,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({
      mensaje: 'Egreso registrado y descontado del saldo acumulado.',
      egreso: insertRes.rows[0],
      nuevo_saldo_disponible: Number((saldoDisponible - montoNum).toFixed(2)),
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error al registrar egreso:', error);
    res.status(500).json({ error: 'Error transaccional al registrar el egreso.' });
  } finally {
    client.release();
  }
}

module.exports = { listarEgresos, registrarEgreso };