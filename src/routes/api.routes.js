const express = require('express');
const router = express.Router();

const { verificarToken, requerirRol, verificarPropietarioOAdmin } = require('../middlewares/auth.middleware');
const authCtrl = require('../controllers/auth.controller');
const usuariosCtrl = require('../controllers/usuarios.controller');
const cargosCtrl = require('../controllers/cargos.controller');
const pagosCtrl = require('../controllers/pagos.controller');
const egresosCtrl = require('../controllers/egresos.controller');
const reportesCtrl = require('../controllers/reportes.controller');

// Autenticación pública y perfil
router.post('/auth/login', authCtrl.login);
router.get('/auth/me', verificarToken, authCtrl.perfilActual);

// Gestión de usuarios / socios (Exclusivo ADMIN)
router.get('/usuarios', verificarToken, requerirRol('ADMIN'), usuariosCtrl.listarUsuarios);
router.post('/usuarios', verificarToken, requerirRol('ADMIN'), usuariosCtrl.crearUsuario);
router.put('/usuarios/:id', verificarToken, requerirRol('ADMIN'), usuariosCtrl.actualizarUsuario);
router.delete('/usuarios/:id', verificarToken, requerirRol('ADMIN'), usuariosCtrl.eliminarUsuario);

// Cargos (Consulta aislada por rol; emisión exclusiva ADMIN)
router.get('/cargos', verificarToken, cargosCtrl.obtenerCargos);
router.get(
  '/cargos/miembro/:id_usuario',
  verificarToken,
  verificarPropietarioOAdmin('id_usuario'),
  cargosCtrl.obtenerCargosPorMiembro
);
router.post('/cargos/mensual', verificarToken, requerirRol('ADMIN'), cargosCtrl.generarCuotaMensual);
router.post('/cargos/extraordinario', verificarToken, requerirRol('ADMIN'), cargosCtrl.crearCargoExtraordinario);

// Pagos y Parcialidades (Consulta aislada por rol; captura exclusiva ADMIN)
router.get('/pagos', verificarToken, pagosCtrl.listarPagos);
router.post('/pagos', verificarToken, requerirRol('ADMIN'), pagosCtrl.registrarPago);

// Egresos operativos (Exclusivo ADMIN)
router.get('/egresos', verificarToken, requerirRol('ADMIN'), egresosCtrl.listarEgresos);
router.post('/egresos', verificarToken, requerirRol('ADMIN'), egresosCtrl.registrarEgreso);

// Tablero global y Corte de Caja (Exclusivo ADMIN)
router.get('/reportes/resumen-global', verificarToken, requerirRol('ADMIN'), reportesCtrl.obtenerResumenGlobal);
router.get('/reportes/corte-caja', verificarToken, requerirRol('ADMIN'), reportesCtrl.generarCorteCaja);

module.exports = router;