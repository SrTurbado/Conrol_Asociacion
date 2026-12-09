const usuarioActual = protegerVista('MIEMBRO');
let cargosCache = [];

async function cargarPortalSocio() {
  if (!usuarioActual) return;

  try {
    const [perfil, cargos, pagos] = await Promise.all([
      apiFetch('/auth/me'),
      apiFetch(`/cargos/miembro/${usuarioActual.id_usuario}`),
      apiFetch('/pagos'),
    ]);

    document.getElementById('headerNombre').textContent = perfil.nombre_completo;
    document.getElementById('headerMeta').textContent = `Matrícula: ${perfil.numero_socio || 'N/A'} | Correo: ${perfil.correo}`;
    document.getElementById('kpiCuotaBase').textContent = formatMoney(perfil.cuota_mensual_base);

    cargosCache = cargos;
    actualizarKpisSocio(cargos);
    renderizarCargosSocio(cargos);
    renderizarPagosSocio(pagos);
  } catch (error) {
    alert(error.message);
  }
}

function actualizarKpisSocio(cargos) {
  let pendiente = 0;
  let abonado = 0;
  let activos = 0;

  cargos.forEach((c) => {
    pendiente += Number(c.saldo_pendiente);
    abonado += Number(c.monto_pagado);
    if (c.estatus !== 'LIQUIDADO') activos++;
  });

  document.getElementById('kpiPendiente').textContent = formatMoney(pendiente);
  document.getElementById('kpiAbonado').textContent = formatMoney(abonado);
  document.getElementById('kpiCargosActivos').textContent = activos;
}

function renderizarCargosSocio(cargos) {
  const tbody = document.getElementById('tablaCargosSocio');
  if (cargos.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No hay cargos registrados.</td></tr>';
    return;
  }

  tbody.innerHTML = cargos
    .map((c) => {
      const abonosHtml =
        c.historial_abonos && c.historial_abonos.length > 0
          ? `<ul class="abonos-list">
              ${c.historial_abonos
                .map(
                  (a) =>
                    `<li>• <strong>${formatMoney(a.monto_abonado)}</strong> (${a.metodo_pago}) - ${formatDate(a.fecha_pago)}</li>`
                )
                .join('')}
            </ul>`
          : '<span class="text-xs text-muted">Sin abonos</span>';

      return `
        <tr>
          <td class="text-xs font-semibold text-muted">
            ${c.tipo_cargo === 'CUOTA_MENSUAL' ? 'Cuota Mensual' : 'Extraordinario'}
          </td>
          <td class="font-semibold">${c.concepto}</td>
          <td class="text-xs text-muted">
            Emitido: ${formatDate(c.fecha_emision)}<br/>
            Vence: ${formatDate(c.fecha_vencimiento)}
          </td>
          <td class="text-right">${formatMoney(c.monto_total)}</td>
          <td class="text-right text-success font-semibold">${formatMoney(c.monto_pagado)}</td>
          <td class="text-right text-danger font-bold">${formatMoney(c.saldo_pendiente)}</td>
          <td class="text-center">${badgeEstatus(c.estatus)}</td>
          <td>${abonosHtml}</td>
        </tr>
      `;
    })
    .join('');
}

function renderizarPagosSocio(pagos) {
  const tbody = document.getElementById('tablaPagosSocio');
  if (pagos.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No tienes recibos registrados.</td></tr>';
    return;
  }

  tbody.innerHTML = pagos
    .map((p) => {
      const detalleTexto = (p.detalles || [])
        .map((d) => `${d.concepto}: ${formatMoney(d.monto_abonado)}`)
        .join(' | ');
      return `
        <tr>
          <td class="font-mono font-bold text-primary">#REC-${String(p.id_pago).padStart(4, '0')}</td>
          <td class="text-xs text-muted">${formatDateTime(p.fecha_pago)}</td>
          <td class="text-xs font-semibold">${p.metodo_pago}</td>
          <td class="text-xs text-muted">${p.referencia || '—'}</td>
          <td class="text-xs">${detalleTexto}</td>
          <td class="text-right font-bold text-success">${formatMoney(p.monto_total_recibido)}</td>
        </tr>
      `;
    })
    .join('');
}

document.getElementById('filtroEstatusSocio').addEventListener('change', (e) => {
  const val = e.target.value;
  const filtrados = val ? cargosCache.filter((c) => c.estatus === val) : cargosCache;
  renderizarCargosSocio(filtrados);
});

document.getElementById('btnProbarIdor').addEventListener('click', async () => {
  const otroId = usuarioActual.id_usuario === 2 ? 3 : 2;
  const box = document.getElementById('resultadoIdor');
  box.classList.remove('hidden');
  box.textContent = `Solicitando GET /api/cargos/miembro/${otroId} desde la sesión del usuario #${usuarioActual.id_usuario}...`;

  try {
    await apiFetch(`/cargos/miembro/${otroId}`);
  } catch (err) {
    box.textContent = `HTTP ${err.status || 403} BLOQUEADO EXITOSAMENTE:\n${JSON.stringify({ error: err.message }, null, 2)}`;
  }
});

cargarPortalSocio();