const bcrypt = require('bcryptjs');
const pool = require('./db');

async function actualizarPasswordsSemilla() {
  try {
    const adminHash = await bcrypt.hash('Admin123*', 10);
    const socioHash = await bcrypt.hash('Socio123*', 10);

    await pool.query(
      "UPDATE usuarios SET password_hash = $1 WHERE rol = 'ADMIN'",
      [adminHash]
    );
    await pool.query(
      "UPDATE usuarios SET password_hash = $1 WHERE rol = 'MIEMBRO'",
      [socioHash]
    );

    console.log('Contraseñas semilla actualizadas correctamente:');
    console.log(' - Admin (admin@asociacion.org): Admin123*');
    console.log(' - Socios (carlos.mendoza@asociacion.org, etc.): Socio123*');
  } catch (error) {
    console.error('Error al actualizar contraseñas semilla:', error);
  } finally {
    await pool.end();
  }
}

actualizarPasswordsSemilla();