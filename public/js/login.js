(function checkExistingSession() {
  const usuario = getUsuario();
  const token = getToken();
  if (usuario && token) {
    window.location.href = usuario.rol === 'ADMIN' ? '/admin.html' : '/socio.html';
  }
})();

function autocompletar(correo, password) {
  document.getElementById('correo').value = correo;
  document.getElementById('password').value = password;
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const alertBox = document.getElementById('alertBox');
  const btnSubmit = document.getElementById('btnSubmit');
  alertBox.classList.add('hidden');
  btnSubmit.disabled = true;
  btnSubmit.textContent = 'Verificando...';

  const correo = document.getElementById('correo').value;
  const password = document.getElementById('password').value;

  try {
    const data = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ correo, password }),
    });

    guardarSesion(data.token, data.usuario);
    window.location.href = data.usuario.rol === 'ADMIN' ? '/admin.html' : '/socio.html';
  } catch (error) {
    alertBox.textContent = error.message;
    alertBox.classList.remove('hidden');
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.textContent = 'Iniciar Sesión';
  }
});