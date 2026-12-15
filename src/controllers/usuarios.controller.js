const bcrypt = require('bcryptjs');
const pool = require('../config/db');

// Listar todos los usuarios con su adeudo pendiente calculado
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
      ORDER BY u.rol ASC, u.numero_socio ASC, u.id_usuario ASC
    `;
    const result = await pool.query(query);
    res.json(result.rows);
  } catch (error) {
    console.error('Error al listar usuarios:', error);
    res.status(500).json({ error: 'Error al obtener el catálogo de miembros.' });
  }
}

// Registrar nuevo socio (MIEMBRO)
async function crearUsuario(req, res) {
  const { numero_socio, nombre_completo, correo, password, cuota_mensual_base } = req.body;

  if (!numero_socio || !nombre_completo || !correo || !password) {
    return res.status(400).json({ error: 'Número de socio, nombre completo, correo y contraseña son obligatorios.' });
  }

  try {
    const password_hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO usuarios (numero_socio, nombre_completo, correo, password_hash, rol, cuota_mensual_base, activo)
       VALUES ($1, $2, $3, $4, 'MIEMBRO', $5, TRUE)
       RETURNING id_usuario, numero_socio, nombre_completo, correo, rol, cuota_mensual_base, activo, fecha_registro`,
      [
        numero_socio.trim(),
        nombre_completo.trim(),
        correo.trim().toLowerCase(),
        password_hash,
        Number(cuota_mensual_base) || 0,
      ]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'El correo o número de socio ya está registrado.' });
    }
    console.error('Error al crear usuario:', error);
    res.status(500).json({ error: 'Error al registrar el socio.' });
  }
}

// Editar datos del socio (matrícula, nombre, correo, cuota base, contraseña o estatus activo)
async function actualizarUsuario(req, res) {
  const { id } = req.params;
  const { numero_socio, nombre_completo, correo, cuota_mensual_base, password, activo } = req.body;

  try {
    const actualRes = await pool.query('SELECT * FROM usuarios WHERE id_usuario = $1', [id]);
    if (actualRes.rows.length === 0) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }
    const actual = actualRes.rows[0];

    const nuevoNumero = numero_socio !== undefined ? numero_socio.trim() : actual.numero_socio;
    const nuevoNombre = nombre_completo !== undefined ? nombre_completo.trim() : actual.nombre_completo;
    const nuevoCorreo = correo !== undefined ? correo.trim().toLowerCase() : actual.correo;
    const nuevaCuota =
      cuota_mensual_base !== undefined ? Number(cuota_mensual_base) : Number(actual.cuota_mensual_base);
    const nuevoActivo = activo !== undefined ? Boolean(activo) : actual.activo;

    if (!nuevoNombre || !nuevoCorreo) {
      return res.status(400).json({ error: 'El nombre completo y el correo son obligatorios.' });
    }
    if (actual.rol === 'MIEMBRO' && !nuevoNumero) {
      return res.status(400).json({ error: 'El número de socio es obligatorio.' });
    }
    if (Number.isNaN(nuevaCuota) || nuevaCuota < 0) {
      return res.status(400).json({ error: 'La cuota mensual base debe ser mayor o igual a $0.00.' });
    }

    let nuevoPasswordHash = actual.password_hash;
    if (password && password.trim().length > 0) {
      if (password.trim().length < 6) {
        return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
      }
      nuevoPasswordHash = await bcrypt.hash(password.trim(), 10);
    }

    const updateRes = await pool.query(
      `UPDATE usuarios
       SET numero_socio = $1,
           nombre_completo = $2,
           correo = $3,
           cuota_mensual_base = $4,
           password_hash = $5,
           activo = $6
       WHERE id_usuario = $7
       RETURNING id_usuario, numero_socio, nombre_completo, correo, rol, cuota_mensual_base, activo, fecha_registro`,
      [nuevoNumero, nuevoNombre, nuevoCorreo, nuevaCuota, nuevoPasswordHash, nuevoActivo, id]
    );

    res.json({
      mensaje: 'Datos del socio actualizados correctamente.',
      usuario: updateRes.rows[0],
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'El correo electrónico o número de socio ya pertenece a otro usuario.' });
    }
    console.error('Error al actualizar usuario:', error);
    res.status(500).json({ error: 'Error al actualizar los datos del socio.' });
  }
}

module.exports = { listarUsuarios, crearUsuario, actualizarUsuario };