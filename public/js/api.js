const API_BASE = '/api';

function getToken() {
  return localStorage.getItem('asociacion_token');
}

function getUsuario() {
  const raw = localStorage.getItem('asociacion_usuario');
  return raw ? JSON.parse(raw) : null;
}

function guardarSesion(token, usuario) {
  localStorage.setItem('asociacion_token', token);
  localStorage.setItem('asociacion_usuario', JSON.stringify(usuario));
}

function cerrarSesion() {
  localStorage.removeItem('asociacion_token');
  localStorage.removeItem('asociacion_usuario');
  window.location.href = '/index.html';
}

function protegerVista(rolRequerido) {
  const token = getToken();
  const usuario = getUsuario();
  if (!token || !usuario) {
    window.location.href = '/index.html';
    return null;
  }
  if (rolRequerido && usuario.rol !== rolRequerido) {
    window.location.href = usuario.rol === 'ADMIN' ? '/admin.html' : '/socio.html';
    return null;
  }
  return usuario;
}

async function apiFetch(endpoint, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (response.status === 401) {
    cerrarSesion();
    throw new Error('Sesión expirada. Inicie sesión nuevamente.');
  }

  if (!response.ok) {
    const err = new Error(data.error || 'Error en la solicitud al servidor.');
    err.status = response.status;
    throw err;
  }

  return data;
}

function formatMoney(valor) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
  }).format(Number(valor) || 0);
}

function formatDate(fechaStr) {
  if (!fechaStr) return '—';
  const fecha = new Date(fechaStr);
  return fecha.toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    timeZone: 'UTC',
  });
}

function formatDateTime(fechaStr) {
  if (!fechaStr) return '—';
  const fecha = new Date(fechaStr);
  return fecha.toLocaleString('es-MX', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function badgeEstatus(estatus) {
  const mapa = {
    LIQUIDADO: 'badge-liquidado',
    PARCIAL: 'badge-parcial',
    PENDIENTE: 'badge-pendiente',
  };
  const cls = mapa[estatus] || '';
  return `<span class="badge ${cls}">${estatus}</span>`;
}

// ============================================================================
// GESTIÓN GLOBAL DE TEMA (CLARO / OSCURO)
// ============================================================================
function aplicarTema(tema) {
  const esOscuro = tema === 'dark';
  if (esOscuro) {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }

  const iconoSol = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
  const iconoLuna = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.innerHTML = esOscuro
      ? `${iconoSol}<span>Modo Claro</span>`
      : `${iconoLuna}<span>Modo Oscuro</span>`;
  });
}

(function inicializarTema() {
  const temaGuardado = localStorage.getItem('theme') || 'light';
  aplicarTema(temaGuardado);

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const actual = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      const siguiente = actual === 'dark' ? 'light' : 'dark';
      localStorage.setItem('theme', siguiente);
      aplicarTema(siguiente);
    });
  });
})();