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