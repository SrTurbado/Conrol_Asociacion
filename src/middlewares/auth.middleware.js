const jwt = require('jsonwebtoken');

function verificarToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Acceso denegado. Token no proporcionado.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // { id_usuario, rol, nombre_completo, numero_socio }
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Token inválido o expirado.' });
  }
}

function requerirRol(...rolesPermitidos) {
  return (req, res, next) => {
    if (!req.user || !rolesPermitidos.includes(req.user.rol)) {
      return res.status(403).json({
        error: 'Acceso prohibido (RBAC): no cuentas con privilegios suficientes para esta operación.',
      });
    }
    next();
  };
}

// Prevención estricta de IDOR: un MIEMBRO solo puede acceder a su propio id_usuario
function verificarPropietarioOAdmin(paramName = 'id_usuario') {
  return (req, res, next) => {
    const idSolicitado = Number(req.params[paramName]);
    if (req.user.rol === 'ADMIN') {
      return next();
    }
    if (req.user.id_usuario !== idSolicitado) {
      return res.status(403).json({
        error: 'Acceso denegado (Anti-IDOR): no está autorizado para consultar información financiera de otro miembro.',
      });
    }
    next();
  };
}

module.exports = {
  verificarToken,
  requerirRol,
  verificarPropietarioOAdmin,
};