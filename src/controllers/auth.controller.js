const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

async function login(req, res) {
  const { correo, password } = req.body;
  if (!correo || !password) {
    return res.status(400).json({ error: 'Debe ingresar correo y contraseña.' });
  }

  try {
    const result = await pool.query(
      'SELECT id_usuario, numero_socio, nombre_completo, correo, password_hash, rol, cuota_mensual_base, activo FROM usuarios WHERE correo = $1',
      [correo.trim().toLowerCase()]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Credenciales incorrectas.' });
    }

    const usuario = result.rows[0];
    if (!usuario.activo) {
      return res.status(403).json({ error: 'La cuenta se encuentra inactiva. Contacte al administrador.' });
    }

    const passwordValida = await bcrypt.compare(password, usuario.password_hash);
    if (!passwordValida) {
      return res.status(401).json({ error: 'Credenciales incorrectas.' });
    }

    const payload = {
      id_usuario: usuario.id_usuario,
      numero_socio: usuario.numero_socio,
      nombre_completo: usuario.nombre_completo,
      correo: usuario.correo,
      rol: usuario.rol,
    };

    const token = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '8h',
    });

    res.json({
      mensaje: 'Inicio de sesión exitoso',
      token,
      usuario: {
        ...payload,
        cuota_mensual_base: Number(usuario.cuota_mensual_base),
      },
    });
  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).json({ error: 'Error interno al iniciar sesión.' });
  }
}

async function perfilActual(req, res) {
  try {
    const result = await pool.query(
      'SELECT id_usuario, numero_socio, nombre_completo, correo, rol, cuota_mensual_base, activo, fecha_registro FROM usuarios WHERE id_usuario = $1',
      [req.user.id_usuario]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error al obtener perfil:', error);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
}

module.exports = { login, perfilActual };