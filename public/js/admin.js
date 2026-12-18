const adminActual = protegerVista('ADMIN');
let usuariosCache = [];
let cargosCache = [];
let ultimoCorteData = null;

function mostrarToast(mensaje, tipo = 'ok') {
  const toast = document.getElementById('toast');
  toast.textContent = mensaje;
  toast.className =
    tipo === 'error'
      ? 'no-print alert alert-error'
      : 'no-print alert alert-success';
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 5000);
}

// Control de menú lateral desplegable y cambio de secciones
const sidebar = document.getElementById('adminSidebar');
const btnToggleSidebar = document.getElementById('btnToggleSidebar');
const btnMobileSidebar = document.getElementById('btnMobileSidebar');

if (sidebar && localStorage.getItem('sidebar_collapsed') === 'true') {
  sidebar.classList.add('collapsed');
}

if (btnToggleSidebar && sidebar) {
  btnToggleSidebar.addEventListener('click', () => {
    if (window.innerWidth <= 900) {
      sidebar.classList.toggle('mobile-open');
    } else {
      sidebar.classList.toggle('collapsed');
      localStorage.setItem('sidebar_collapsed', sidebar.classList.contains('collapsed'));
    }
  });
}

if (btnMobileSidebar && sidebar) {
  btnMobileSidebar.addEventListener('click', () => {
    sidebar.classList.toggle('mobile-open');
  });
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');

    const target = btn.dataset.tab;
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== target);
    });

    if (sidebar && window.innerWidth <= 900) {
      sidebar.classList.remove('mobile-open');
    }
  });
});

async function cargarTodo() {
  if (!adminActual) return;
  document.getElementById('adminNombre').textContent = adminActual.nombre_completo;

  const hoy = new Date().toISOString().split('T')[0];
  if (!document.getElementById('corteFin').value) {
    document.getElementById('corteFin').value = hoy;
  }

  await Promise.all([
    cargarResumenGlobal(),
    cargarUsuarios(),
    cargarCargos(),
    cargarPagos(),
    cargarEgresos(),
  ]);
  await ejecutarCorteCaja();
}

async function cargarResumenGlobal() {
  const data = await apiFetch('/reportes/resumen-global');
  document.getElementById('kpiRecaudado').textContent = formatMoney(data.total_recaudado);
  document.getElementById('kpiGastado').textContent = formatMoney(data.total_gastado);
  document.getElementById('kpiSaldoNeto').textContent = formatMoney(data.saldo_neto_disponible);
  document.getElementById('kpiCartera').textContent = formatMoney(data.cartera_pendiente);
}

async function cargarUsuarios() {
  usuariosCache = await apiFetch('/usuarios');
  const sociosActivos = usuariosCache.filter((u) => u.rol === 'MIEMBRO' && u.activo);

  const opcionesSocios = sociosActivos
    .map((s) => `<option value="${s.id_usuario}">${s.numero_socio} - ${s.nombre_completo}</option>`)
    .join('');

  document.getElementById('pagoSelectSocio').innerHTML =
    `<option value="">-- Selecciona un socio --</option>${opcionesSocios}`;
  document.getElementById('cuotaSocio').innerHTML =
    `<option value="">Todos los socios activos (${sociosActivos.length})</option>${opcionesSocios}`;
  document.getElementById('extraDestinatario').innerHTML =
    `<option value="TODOS">Todo el padrón activo (${sociosActivos.length})</option>${opcionesSocios}`;

  document.getElementById('tablaUsuarios').innerHTML = usuariosCache
    .map(
      (u) => `
      <tr>
        <td class="font-mono text-xs font-bold">${u.numero_socio || 'ADMIN'}</td>
        <td class="font-semibold">${u.nombre_completo}</td>
        <td class="text-xs text-muted">${u.correo}</td>
        <td class="text-xs font-semibold">${u.rol}</td>
        <td class="text-right">${formatMoney(u.cuota_mensual_base)}</td>
        <td class="text-right font-bold ${Number(u.adeudo_total) > 0 ? 'text-danger' : 'text-success'}">
          ${formatMoney(u.adeudo_total)}
        </td>
        <td class="text-center">
          <span class="badge ${u.activo ? 'badge-activo' : 'badge-inactivo'}">
            ${u.activo ? 'Activo' : 'Inactivo'}
          </span>
        </td>
        <td class="text-center">
          ${
            u.id_usuario !== adminActual.id_usuario
              ? `<div style="display:inline-flex; gap:0.65rem; justify-content:center; flex-wrap:wrap;">
                  ${
                    u.rol === 'MIEMBRO'
                      ? `<button type="button" onclick="abrirModalEditarSocio(${u.id_usuario})" class="btn-link">Editar</button>`
                      : ''
                  }
                  <button type="button" onclick="toggleActivoUsuario(${u.id_usuario}, ${!u.activo})" class="btn-link">
                    ${u.activo ? 'Desactivar' : 'Reactivar'}
                  </button>
                  ${
                    u.rol === 'MIEMBRO'
                      ? `<button type="button" onclick="confirmarEliminarSocio(${u.id_usuario})" class="btn-link btn-link--danger">Eliminar</button>`
                      : ''
                  }
                </div>`
              : '<span class="text-xs text-muted">Sesión actual</span>'
          }
        </td>
      </tr>
    `
    )
    .join('');
}
async function confirmarEliminarSocio(idUsuario) {
  const socio = usuariosCache.find((u) => u.id_usuario === idUsuario);
  if (!socio) return;

  const etiqueta = `${socio.numero_socio ? socio.numero_socio + ' - ' : ''}${socio.nombre_completo}`;
  if (!confirm(`¿Seguro que deseas eliminar permanentemente al socio ${etiqueta}?\n\nEsta acción no se puede deshacer.`)) {
    return;
  }

  try {
    const res = await apiFetch(`/usuarios/${idUsuario}`, { method: 'DELETE' });
    mostrarToast(res.mensaje || 'Socio eliminado permanentemente.');
    await cargarTodo();
  } catch (err) {
    if (err.message && err.message.includes('registros contables asociados')) {
      const confirmarCascada = confirm(
        `${err.message}\n\nADVERTENCIA: Si continúas, se borrarán también sus cargos y recibos de pago, lo que alterará los totales y el Corte de Caja.\n\n¿Eliminar de todas formas?`
      );
      if (!confirmarCascada) return;

      try {
        const resForzado = await apiFetch(`/usuarios/${idUsuario}?forzar=true`, { method: 'DELETE' });
        mostrarToast(resForzado.mensaje || 'Socio y su historial eliminados.');
        await cargarTodo();
      } catch (errForzado) {
        mostrarToast(errForzado.message, 'error');
      }
      return;
    }

    mostrarToast(err.message, 'error');
  }
}
async function toggleActivoUsuario(id, nuevoEstado) {
  try {
    await apiFetch(`/usuarios/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ activo: nuevoEstado }),
    });
    mostrarToast('Estatus del usuario actualizado.');
    await cargarUsuarios();
  } catch (err) {
    mostrarToast(err.message, 'error');
  }
}

function abrirModalEditarSocio(idUsuario) {
  const socio = usuariosCache.find((u) => u.id_usuario === idUsuario);
  if (!socio) return;

  document.getElementById('editUsrId').value = socio.id_usuario;
  document.getElementById('editUsrNumero').value = socio.numero_socio || '';
  document.getElementById('editUsrNombre').value = socio.nombre_completo;
  document.getElementById('editUsrCorreo').value = socio.correo;
  document.getElementById('editUsrCuota').value = Number(socio.cuota_mensual_base);
  document.getElementById('editUsrPassword').value = '';

  document.getElementById('modalEditarSocio').classList.remove('hidden');
}

function cerrarModalEditarSocio() {
  document.getElementById('modalEditarSocio').classList.add('hidden');
}

document.getElementById('formEditarSocio').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('editUsrId').value;
  const password = document.getElementById('editUsrPassword').value;

  const payload = {
    numero_socio: document.getElementById('editUsrNumero').value,
    nombre_completo: document.getElementById('editUsrNombre').value,
    correo: document.getElementById('editUsrCorreo').value,
    cuota_mensual_base: document.getElementById('editUsrCuota').value,
  };

  if (password.trim().length > 0) {
    payload.password = password;
  }

  try {
    const res = await apiFetch(`/usuarios/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    cerrarModalEditarSocio();
    mostrarToast(res.mensaje || 'Datos del socio actualizados.');
    await cargarTodo();
  } catch (err) {
    mostrarToast(err.message, 'error');
  }
});

document.getElementById('formUsuario').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiFetch('/usuarios', {
      method: 'POST',
      body: JSON.stringify({
        rol: 'MIEMBRO',
        numero_socio: document.getElementById('usrNumero').value,
        nombre_completo: document.getElementById('usrNombre').value,
        cuota_mensual_base: document.getElementById('usrCuota').value,
        correo: document.getElementById('usrCorreo').value,
        password: document.getElementById('usrPassword').value,
      }),
    });
    e.target.reset();
    document.getElementById('usrCuota').value = '500';
    mostrarToast('Socio registrado correctamente en el padrón.');
    await cargarTodo();
  } catch (err) {
    mostrarToast(err.message, 'error');
  }
});


// CARGOS Y CUOTAS

async function cargarCargos() {
  cargosCache = await apiFetch('/cargos');
  renderizarCargosAdmin(cargosCache);
}

function renderizarCargosAdmin(lista) {
  document.getElementById('tablaCargosAdmin').innerHTML = lista
    .map(
      (c) => `
      <tr>
        <td>
          <span class="font-mono text-xs text-muted">${c.numero_socio}</span>
          <span class="font-semibold" style="display:block;">${c.nombre_socio}</span>
        </td>
        <td class="text-xs font-semibold text-muted">
          ${c.tipo_cargo === 'CUOTA_MENSUAL' ? 'Cuota Mensual' : 'Extraordinario'}
        </td>
        <td>${c.concepto}</td>
        <td class="text-right">${formatMoney(c.monto_total)}</td>
        <td class="text-right text-success">${formatMoney(c.monto_pagado)}</td>
        <td class="text-right font-bold text-danger">${formatMoney(c.saldo_pendiente)}</td>
        <td class="text-center">${badgeEstatus(c.estatus)}</td>
      </tr>
    `
    )
    .join('');
}

document.getElementById('filtroCargosEstatus').addEventListener('change', (e) => {
  const est = e.target.value;
  renderizarCargosAdmin(est ? cargosCache.filter((c) => c.estatus === est) : cargosCache);
});

document.getElementById('formCuotaMensual').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await apiFetch('/cargos/mensual', {
      method: 'POST',
      body: JSON.stringify({
        periodo_mes: document.getElementById('cuotaMes').value,
        periodo_anio: document.getElementById('cuotaAnio').value,
        id_usuario: document.getElementById('cuotaSocio').value || null,
        fecha_vencimiento: document.getElementById('cuotaVencimiento').value || null,
      }),
    });
    mostrarToast(res.mensaje);
    await cargarTodo();
  } catch (err) {
    mostrarToast(err.message, 'error');
  }
});

document.getElementById('formExtraordinario').addEventListener('submit', async (e) => {
  e.preventDefault();
  const dest = document.getElementById('extraDestinatario').value;
  try {
    const res = await apiFetch('/cargos/extraordinario', {
      method: 'POST',
      body: JSON.stringify({
        concepto: document.getElementById('extraConcepto').value,
        monto_total: document.getElementById('extraMonto').value,
        fecha_vencimiento: document.getElementById('extraVencimiento').value || null,
        aplicar_a_todos: dest === 'TODOS',
        id_usuario: dest === 'TODOS' ? null : Number(dest),
      }),
    });
    e.target.reset();
    mostrarToast(res.mensaje);
    await cargarTodo();
  } catch (err) {
    mostrarToast(err.message, 'error');
  }
});

// CAJA Y PARCIALIDADES

document.getElementById('pagoSelectSocio').addEventListener('change', async (e) => {
  const idUsuario = e.target.value;
  const contenedor = document.getElementById('contenedorCargosAbonar');
  document.getElementById('totalRecibirLive').textContent = '$0.00';

  if (!idUsuario) {
    contenedor.innerHTML = '<p class="empty-state">Selecciona un miembro para cargar sus cargos con saldo pendiente.</p>';
    return;
  }

  const cargosSocio = await apiFetch(`/cargos?id_usuario=${idUsuario}`);
  const pendientes = cargosSocio.filter((c) => c.estatus !== 'LIQUIDADO');

  if (pendientes.length === 0) {
    contenedor.innerHTML = '<p class="empty-state empty-state--success">Este socio no tiene adeudos pendientes por liquidar.</p>';
    return;
  }

  contenedor.innerHTML = `
    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Concepto del Cargo</th>
            <th class="text-center">Estatus</th>
            <th class="text-right">Saldo Insoluto</th>
            <th class="text-right">Monto a Abonar ($)</th>
          </tr>
        </thead>
        <tbody>
          ${pendientes
            .map(
              (c) => `
            <tr>
              <td class="font-semibold">${c.concepto}</td>
              <td class="text-center">${badgeEstatus(c.estatus)}</td>
              <td class="text-right font-bold text-danger">${formatMoney(c.saldo_pendiente)}</td>
              <td class="text-right">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="${c.saldo_pendiente}"
                  data-id-cargo="${c.id_cargo}"
                  placeholder="0.00"
                  class="input-abono"
                />
              </td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  document.querySelectorAll('.input-abono').forEach((inp) => {
    inp.addEventListener('input', recalcularTotalLive);
  });
});

function recalcularTotalLive() {
  let suma = 0;
  document.querySelectorAll('.input-abono').forEach((inp) => {
    const val = Number(inp.value);
    if (val > 0) suma += val;
  });
  document.getElementById('totalRecibirLive').textContent = formatMoney(suma);
}

document.getElementById('formPago').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id_usuario = Number(document.getElementById('pagoSelectSocio').value);
  const metodo_pago = document.getElementById('pagoMetodo').value;
  const referencia = document.getElementById('pagoReferencia').value;

  const abonos = [];
  document.querySelectorAll('.input-abono').forEach((inp) => {
    const monto = Number(inp.value);
    if (monto > 0) {
      abonos.push({
        id_cargo: Number(inp.dataset.idCargo),
        monto_abonado: monto,
      });
    }
  });

  if (abonos.length === 0) {
    return mostrarToast('Ingresa un monto mayor a $0.00 en al menos un cargo.', 'error');
  }

  try {
    const res = await apiFetch('/pagos', {
      method: 'POST',
      body: JSON.stringify({ id_usuario, metodo_pago, referencia, abonos }),
    });
    e.target.reset();
    document.getElementById('contenedorCargosAbonar').innerHTML =
      '<p class="empty-state">Selecciona un miembro para cargar sus cargos con saldo pendiente.</p>';
    document.getElementById('totalRecibirLive').textContent = '$0.00';
    mostrarToast(`${res.mensaje} (Recibo #${res.recibo.id_pago})`);
    await cargarTodo();
  } catch (err) {
    mostrarToast(err.message, 'error');
  }
});

async function cargarPagos() {
  const pagos = await apiFetch('/pagos');
  document.getElementById('tablaPagosAdmin').innerHTML = pagos
    .map((p) => {
      const detalles = (p.detalles || [])
        .map((d) => `${d.concepto} (${formatMoney(d.monto_abonado)})`)
        .join(', ');
      return `
        <tr>
          <td class="font-mono font-bold text-primary">#REC-${String(p.id_pago).padStart(4, '0')}</td>
          <td class="text-xs text-muted">${formatDateTime(p.fecha_pago)}</td>
          <td class="font-semibold">${p.numero_socio} - ${p.nombre_socio}</td>
          <td class="text-xs">${p.metodo_pago} ${p.referencia ? `(${p.referencia})` : ''}</td>
          <td class="text-xs text-muted">${detalles}</td>
          <td class="text-right font-bold text-success">${formatMoney(p.monto_total_recibido)}</td>
        </tr>
      `;
    })
    .join('');
}


// EGRESOS OPERATIVOS

async function cargarEgresos() {
  const egresos = await apiFetch('/egresos');
  document.getElementById('tablaEgresos').innerHTML = egresos
    .map(
      (eg) => `
      <tr>
        <td class="font-mono text-xs font-bold text-danger">#EGR-${String(eg.id_egreso).padStart(4, '0')}</td>
        <td class="text-xs text-muted">${formatDateTime(eg.fecha_egreso)}</td>
        <td class="text-xs font-semibold">${eg.categoria}</td>
        <td class="font-semibold">${eg.concepto}</td>
        <td class="text-xs text-muted">${eg.comprobante_ref || '—'}</td>
        <td class="text-right font-bold text-danger">-${formatMoney(eg.monto)}</td>
      </tr>
    `
    )
    .join('');
}

document.getElementById('formEgreso').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const res = await apiFetch('/egresos', {
      method: 'POST',
      body: JSON.stringify({
        concepto: document.getElementById('egresoConcepto').value,
        categoria: document.getElementById('egresoCategoria').value,
        monto: document.getElementById('egresoMonto').value,
        comprobante_ref: document.getElementById('egresoComprobante').value,
      }),
    });
    e.target.reset();
    mostrarToast(`${res.mensaje} Nuevo saldo disponible: ${formatMoney(res.nuevo_saldo_disponible)}`);
    await cargarTodo();
  } catch (err) {
    mostrarToast(err.message, 'error');
  }
});


// CORTE DE CAJA Y EXPORTACIÓN CSV / PDF

async function ejecutarCorteCaja() {
  const fecha_inicio = document.getElementById('corteInicio').value;
  const fecha_fin = document.getElementById('corteFin').value;
  if (!fecha_inicio || !fecha_fin) return;

  try {
    const data = await apiFetch(`/reportes/corte-caja?fecha_inicio=${fecha_inicio}&fecha_fin=${fecha_fin}`);
    ultimoCorteData = data;

    document.getElementById('corteSubtitulo').textContent =
      `Periodo auditado: del ${fecha_inicio} al ${fecha_fin}`;
    document.getElementById('corteSaldoInicial').textContent = formatMoney(data.resumen.saldo_inicial);
    document.getElementById('corteIngresos').textContent = formatMoney(data.resumen.total_ingresos_periodo);
    document.getElementById('corteEgresos').textContent = formatMoney(data.resumen.total_egresos_periodo);
    document.getElementById('corteFlujoNeto').textContent = formatMoney(data.resumen.flujo_neto_periodo);
    document.getElementById('corteSaldoFinal').textContent = formatMoney(data.resumen.saldo_final_caja);
    document.getElementById('corteTotalDeudores').textContent = formatMoney(
      data.resumen.total_adeudo_periodo || 0
    );

    document.getElementById('tablaCorteIngresos').innerHTML =
      data.ingresos.length === 0
        ? '<tr><td colspan="6" class="empty-state">Sin ingresos en este periodo.</td></tr>'
        : data.ingresos
            .map(
              (i) => `
          <tr>
            <td class="font-mono">#REC-${String(i.id_pago).padStart(4, '0')}</td>
            <td>${formatDateTime(i.fecha_pago)}</td>
            <td class="font-semibold">${i.numero_socio} - ${i.miembro}</td>
            <td>${i.conceptos_cubiertos || '—'}</td>
            <td>${i.metodo_pago}</td>
            <td class="text-right font-bold text-success">${formatMoney(i.monto_total_recibido)}</td>
          </tr>
        `
            )
            .join('');

    document.getElementById('tablaCorteEgresos').innerHTML =
      data.egresos.length === 0
        ? '<tr><td colspan="6" class="empty-state">Sin egresos en este periodo.</td></tr>'
        : data.egresos
            .map(
              (eg) => `
          <tr>
            <td class="font-mono">#EGR-${String(eg.id_egreso).padStart(4, '0')}</td>
            <td>${formatDateTime(eg.fecha_egreso)}</td>
            <td>${eg.categoria}</td>
            <td class="font-semibold">${eg.concepto}</td>
            <td>${eg.comprobante_ref || '—'}</td>
            <td class="text-right font-bold text-danger">-${formatMoney(eg.monto)}</td>
          </tr>
        `
            )
            .join('');

    const deudores = data.deudores || [];
    document.getElementById('tablaCorteDeudores').innerHTML =
      deudores.length === 0
        ? '<tr><td colspan="7" class="empty-state">No hay socios con adeudos pendientes emitidos en este periodo.</td></tr>'
        : deudores
            .map(
              (d) => `
          <tr>
            <td class="font-semibold">${d.numero_socio} - ${d.miembro}</td>
            <td>${d.concepto}</td>
            <td>
              Emitido: ${formatDate(d.fecha_emision)}<br/>
              Vence: ${formatDate(d.fecha_vencimiento)}
            </td>
            <td class="text-right">${formatMoney(d.monto_total)}</td>
            <td class="text-right text-success">${formatMoney(d.monto_pagado)}</td>
            <td class="text-right font-bold text-warning">${formatMoney(d.saldo_pendiente)}</td>
            <td class="text-center">${badgeEstatus(d.estatus)}</td>
          </tr>
        `
            )
            .join('');
  } catch (err) {
    mostrarToast(err.message, 'error');
  }
}

document.getElementById('formCorteCaja').addEventListener('submit', (e) => {
  e.preventDefault();
  ejecutarCorteCaja();
});

document.getElementById('btnExportarCSV').addEventListener('click', () => {
  if (!ultimoCorteData) return;
  const { rango, resumen, ingresos, egresos, deudores = [] } = ultimoCorteData;

  const filas = [
    ['REPORTE DE CORTE DE CAJA - ASOCIACION'],
    [`Periodo:,${rango.fecha_inicio} al ${rango.fecha_fin}`],
    [],
    ['RESUMEN FINANCIERO'],
    ['Saldo Inicial Acumulado', resumen.saldo_inicial],
    ['(+) Total Ingresos del Periodo', resumen.total_ingresos_periodo],
    ['(-) Total Egresos del Periodo', resumen.total_egresos_periodo],
    ['Flujo Neto del Periodo', resumen.flujo_neto_periodo],
    ['Saldo Final en Caja', resumen.saldo_final_caja],
    ['Total Cartera Pendiente del Periodo (Informativo)', resumen.total_adeudo_periodo || 0],
    [],
    ['DETALLE DE INGRESOS'],
    ['Folio', 'Fecha', 'Socio', 'Conceptos', 'Metodo', 'Referencia', 'Monto'],
    ...ingresos.map((i) => [
      `REC-${i.id_pago}`,
      i.fecha_pago,
      `${i.numero_socio} ${i.miembro}`,
      `"${i.conceptos_cubiertos || ''}"`,
      i.metodo_pago,
      i.referencia || '',
      i.monto_total_recibido,
    ]),
    [],
    ['DETALLE DE EGRESOS'],
    ['Folio', 'Fecha', 'Categoria', 'Concepto', 'Comprobante', 'Monto'],
    ...egresos.map((e) => [
      `EGR-${e.id_egreso}`,
      e.fecha_egreso,
      e.categoria,
      `"${e.concepto}"`,
      e.comprobante_ref || '',
      e.monto,
    ]),
    [],
    ['DEUDORES Y CARGOS PENDIENTES DEL PERIODO (INFORMATIVO)'],
    ['Socio', 'Concepto', 'Fecha Emision', 'Estatus', 'Total Cargo', 'Abonado', 'Saldo Pendiente'],
    ...deudores.map((d) => [
      `${d.numero_socio} ${d.miembro}`,
      `"${d.concepto}"`,
      d.fecha_emision,
      d.estatus,
      d.monto_total,
      d.monto_pagado,
      d.saldo_pendiente,
    ]),
  ];

  const csvContenido = '\uFEFF' + filas.map((f) => f.join(',')).join('\n');
  const blob = new Blob([csvContenido], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Corte_Caja_${rango.fecha_inicio}_a_${rango.fecha_fin}.csv`;
  link.click();
  URL.revokeObjectURL(url);
});

cargarTodo();