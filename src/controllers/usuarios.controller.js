const bcrypt = require('bcryptjs');
const pool = require('../config/db');

async function listarUsuarios(req, res) {
  try {
    const query = `
      SELECT
        u.id_usuario,
        u.numero_socio,
        u.nombre_completo,
        u.correo,
        u.rol,
        u.cuota_mensual_base,
        u.activo,
        u.fecha_registro,
        COALESCE(SUM(c.saldo_pendiente) FILTER (WHERE c.estatus IN ('PENDIENTE', 'PARCIAL')), 0) AS adeudo_total
      FROM usuarios u
      LEFT JOIN cargos c ON u.id_usuario = c.id_usuario
      GROUP BY u.id_usuario
      ORDER BY u.rol ASC, u.id_usuario ASC
    `;
    const result = await pool.query(query);
    res.json(result.rows);
  } catch (error) {
    console.error('Error al listar usuarios:', error);
    res.status(500).json({ error: 'Error al obtener el catálogo de usuarios.' });
  }
}

async function crearUsuario(req, res) {
  const { numero_socio, nombre_completo, correo, password, rol, cuota_mensual_base } = req.body;

  if (!nombre_completo || !correo || !password) {
    return res.status(400).json({ error: 'Nombre completo, correo y contraseña son obligatorios.' });
  }

  const rolAsignado = rol === 'ADMIN' ? 'ADMIN' : 'MIEMBRO';
  if (rolAsignado === 'MIEMBRO' && !numero_socio) {
    return res.status(400).json({ error: 'El número de socio es obligatorio para miembros.' });
  }

  try {
    const password_hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO usuarios (numero_socio, nombre_completo, correo, password_hash, rol, cuota_mensual_base, activo)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       RETURNING id_usuario, numero_socio, nombre_completo, correo, rol, cuota_mensual_base, activo, fecha_registro`,
      [
        rolAsignado === 'ADMIN' ? (numero_socio || null) : numero_socio.trim(),
        nombre_completo.trim(),
        correo.trim().toLowerCase(),
        password_hash,
        rolAsignado,
        Number(cuota_mensual_base) || 0,
      ]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'El correo o número de socio ya está registrado.' });
    }
    console.error('Error al crear usuario:', error);
    res.status(500).json({ error: 'Error al registrar el usuario.' });
  }
}

async function actualizarUsuario(req, res) {
  const id_usuario = Number(req.params.id);
  const { numero_socio, nombre_completo, cuota_mensual_base, activo } = req.body;

  try {
    const result = await pool.query(
      `UPDATE usuarios
       SET numero_socio = COALESCE($1, numero_socio),
           nombre_completo = COALESCE($2, nombre_completo),
           cuota_mensual_base = COALESCE($3, cuota_mensual_base),
           activo = COALESCE($4, activo)
       WHERE id_usuario = $5
       RETURNING id_usuario, numero_socio, nombre_completo, correo, rol, cuota_mensual_base, activo`,
      [numero_socio, nombre_completo, cuota_mensual_base, activo, id_usuario]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'El número de socio ya pertenece a otro miembro.' });
    }
    console.error('Error al actualizar usuario:', error);
    res.status(500).json({ error: 'Error al actualizar el miembro.' });
  }
}

module.exports = { listarUsuarios, crearUsuario, actualizarUsuario };