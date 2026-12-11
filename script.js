const $ = id => document.getElementById(id);
const esc = v => ApiActivaciones.escapar(v);
let catalogo = [], configRecursos = {}, registroEditando = null, catalogoBorrador = [], revisionBorrador = 0;
let guardando = false, requestId = '';
function formato(t) { return new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'short',hourCycle:'h23'}).format(new Date(t)); }
function mostrarCarga(visible) { $('pantallaCarga').classList.toggle('hidden',!visible); $('mainContent').setAttribute('aria-busy',String(visible)); }
function actualizarCatalogoClasico() {
  $('btnServiciosRecursos').classList.toggle('hidden',currentUser.role !== 'SUPERADMIN');
  $('filtroServicio').innerHTML = '<option value="TODOS">Todos los servicios</option>' + catalogo.map(c=>`<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('');
  $('btnNuevaActivacion').disabled = !configRecursos.revisado;
  $('avisoRecursos').textContent = configRecursos.revisado ? '' : 'Administración debe revisar y guardar Servicios y recursos antes de recibir nuevas reservas.';
}
async function fetchActivacionesClasico(url, opciones={}) {
  const d = opciones.body ? JSON.parse(opciones.body) : {action:'read'};
  const res = await ApiActivaciones.llamar(d.action,d); return {ok:true,json:async()=>res};
}
const GOOGLE_SCRIPT_URL = ACTIVACIONES_CONFIG.apiUrl;

let datosPendientesGuardar = [];
let intervaloConfirmacion = null;
let currentUser = null; 
let registrosCargados = [];
let listaAdmins = [];
let calendarObj = null;
let idEventoEditando = null;
let contadorFilas = 0;

function limpiarCacheLocal() {
  localStorage.removeItem('dashboard_cache');
  localStorage.removeItem('dashboard_cache_time');
  console.log("🧹 Caché local eliminada.");
}

// 2. PRECARGA SILENCIOSA CORREGIDA
function precargarDatosSilencioso() {
  const cacheData = localStorage.getItem('dashboard_cache');
  const cacheTime = localStorage.getItem('dashboard_cache_time');
  const DIEZ_MINUTOS = 10 * 60 * 1000;

  if (cacheData && cacheTime && (Date.now() - cacheTime < DIEZ_MINUTOS)) return;

  fetchActivacionesClasico(GOOGLE_SCRIPT_URL, { method: 'GET', redirect: 'follow' })
    .then(response => response.json())
    .then(resData => {
      if (resData.status !== 'error' && resData.registros) {
        localStorage.setItem('dashboard_cache', JSON.stringify({
          registros: resData.registros,
          admins: resData.admins || []
        }));
        localStorage.setItem('dashboard_cache_time', Date.now().toString());
      }
    })
    .catch(err => console.warn("Fallo precarga silenciosa:", err));
}

// --- LOGIN DE GOOGLE ---
function parseJwt(token) {
  const base64Url = token.split('.')[1];
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const jsonPayload = decodeURIComponent(window.atob(base64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
  return JSON.parse(jsonPayload);
}

window.handleCredentialResponse = async function(response) {
  sessionStorage.setItem('activaciones_id_token', response.credential);
  const data = parseJwt(response.credential);
  const email = data.email.toLowerCase().trim();

  if (!email.endsWith('@esan.edu.pe')) {
    const err = document.getElementById('loginError');
    err.innerText = "Acceso denegado: Se requiere una cuenta con dominio @esan.edu.pe";
    err.classList.remove('hidden');
    return;
  }

  currentUser = { email: email, name: data.name };
  sessionStorage.setItem('currentUser', JSON.stringify(currentUser));

  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('mainHeader').classList.remove('hidden');
  document.getElementById('mainContent').classList.remove('hidden');
  document.getElementById('userNombre').innerText = currentUser.name;
  document.getElementById('solicita').value = currentUser.name;

  await cargarDatosDesdeGoogle();
};

// --- CERRAR SESIÓN ---
function cerrarSesion() {
  sessionStorage.removeItem('activaciones_id_token');
  sessionStorage.removeItem('currentUser');
  localStorage.removeItem('registrosCargados');
  location.reload();
}

// --- TOASTS ---
function mostrarToast(mensaje, tipo = 'exito') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  const bgColor = tipo === 'exito' ? 'bg-emerald-600' : 'bg-marca-rojo';
  toast.className = `${bgColor} text-white px-4 py-3 rounded-xl shadow-xl text-xs font-medium flex items-center gap-3 pointer-events-auto transition-all z-50`;
  const label = document.createElement("span"); label.textContent = mensaje;
  const close = document.createElement("button"); close.textContent = "✕"; close.onclick = () => toast.remove();
  toast.append(label,close);
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
}

// --- FUNCIÓN PARA LIMPIAR CACHÉ LOCAL CUANDO SE HAGAN CAMBIOS ---
function limpiarCacheLocal() {
  localStorage.removeItem('dashboard_cache');
  localStorage.removeItem('dashboard_cache_time');
  console.log("🧹 Caché local eliminada tras cambio/modificación.");
}

// --- CARGA DE DATOS OPTIMIZADA CON VALIDACIÓN Y ANTI-CACHÉ ---
async function cargarDatosDesdeGoogle() {
  mostrarCarga(true);
  try {
    const data = await ApiActivaciones.llamar('read');
    registrosCargados = data.registros || []; listaAdmins = data.admins || [];
    currentUser = data.user; catalogo = data.catalogo; configRecursos = data.config;
    sessionStorage.setItem('currentUser',JSON.stringify(currentUser));
    configurarInterfazSegunRol(); actualizarCatalogoClasico();
    document.getElementById('loader').classList.add('hidden');
    document.getElementById('calendarContainer').classList.remove('hidden');
    inicializarCalendario();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  } catch(e) { mostrarToast(e.message,'error'); return false; }
  finally { mostrarCarga(false); }
}

function configurarInterfazSegunRol() {
  const badge = document.getElementById('badgeRol');
  const filtroArea = document.getElementById('filtroArea');
  const filtroServicio = document.getElementById('filtroServicio');
  const btnDashboard = document.getElementById('btnDashboard'); // 🟢 AGREGAR

  // 🟢 AGREGAR: Actualiza el almacenamiento con el rol verificado
  sessionStorage.setItem('currentUser', JSON.stringify(currentUser));

  if (currentUser.role === 'SUPERADMIN') {
    badge.innerText = 'Super Admin';
    badge.className = 'text-xs bg-red-100 text-marca-rojo px-2 py-0.5 rounded-full uppercase ml-2 font-bold';
    document.getElementById('btnGestionAdmins').classList.remove('hidden');
    document.getElementById('btnExcel').classList.remove('hidden');
    if (btnDashboard) btnDashboard.classList.remove('hidden'); // 🟢 Muestra botón a SuperAdmin

    if (filtroArea) filtroArea.classList.remove('hidden');
    if (filtroServicio) filtroServicio.classList.remove('hidden');
  } else {
    badge.innerText = 'Cliente';
    badge.className = 'text-xs bg-gray-200 text-gray-700 px-2 py-0.5 rounded-full uppercase ml-2 font-bold';
    document.getElementById('btnGestionAdmins').classList.add('hidden');
    document.getElementById('btnExcel').classList.add('hidden');
    if (btnDashboard) btnDashboard.classList.add('hidden'); // 🔴 Oculta botón a Clientes

    if (filtroArea) filtroArea.classList.add('hidden');
    if (filtroServicio) filtroServicio.classList.add('hidden');
  }
}

// --- CALENDARIO Y FILTROS ---
function generarEventosProcesados() {
  const areaFiltro = document.getElementById('filtroArea')?.value || 'TODAS';
  const servicioFiltro = document.getElementById('filtroServicio')?.value || 'TODOS';
  const busquedaTexto = (document.getElementById('buscadorTexto')?.value || '').toLowerCase().trim();

  // Obtener fecha actual en formato YYYY-MM-DD
  const hoy = new Date();
  const hoyStr = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;

  return registrosCargados
    .filter(r => r && r.fecha)
    .filter(r => {
      if (areaFiltro !== 'TODAS' && (r.area || '') !== areaFiltro) return false;
      if (servicioFiltro !== 'TODOS' && Reservas.servicio(r,catalogo)?.id !== servicioFiltro) return false;
      
      if (busquedaTexto) {
        const matchEvento = (r.tipoEvento || '').toLowerCase().includes(busquedaTexto);
        const matchSolicita = (r.solicita || '').toLowerCase().includes(busquedaTexto);
        if (!matchEvento && !matchSolicita) return false;
      }
      return true;
    })
    .map(r => {
      const fechaISO = String(r.fecha).split('T')[0];
      const esCancelado = r.estado === 'Cancelado';
      const servicio = r.tipoServicio || '';
      
      const correoReg = (r.correoSolicitante || '').toLowerCase().trim();
      const esMiEvento = correoReg === currentUser.email;
      const esSuperUsuario = currentUser.role === 'SUPERADMIN';
      const tienePermiso = esSuperUsuario || esMiEvento;

      if (!tienePermiso) {
        return {
          id: r.numEvento,
          title: r.tipoEvento || 'Sin título',
          start: r.horaInicio ? fechaISO + "T" + r.horaInicio : fechaISO,
          end: r.horaFin ? (r.fechaFin || fechaISO) + "T" + r.horaFin : Reservas.sumarDias(fechaISO, Number(r.diasServicio) || 1),
          backgroundColor: '#000000',
          borderColor: '#000000',
          textColor: '#ffffff',
          extendedProps: { permitirClick: false }
        };
      }

      // ASIGNACIÓN DE COLORES
      let color = '#6B7280'; 
      if (esCancelado) {
        color = '#000000'; // Negro: Eventos cancelados
      } else if (fechaISO < hoyStr) {
        color = '#6B7280'; // Gris: Eventos anteriores al día actual
      } else if (servicio.includes('Foto Gif')) {
        color = '#E3173E'; // Rojo
      } else if (servicio === 'Foto Booth') {
        color = '#2563EB'; // Azul
      } else if (servicio === '360°') {
        color = '#16A34A'; // Verde
      }

      if (!esCancelado && fechaISO >= hoyStr) color = Reservas.servicio(r,catalogo)?.color || color;
      return {
        id: r.numEvento,
        title: `${r.tipoEvento || 'Sin título'} [${servicio}]`,
        start: r.horaInicio ? fechaISO + "T" + r.horaInicio : fechaISO,
          end: r.horaFin ? (r.fechaFin || fechaISO) + "T" + r.horaFin : Reservas.sumarDias(fechaISO, Number(r.diasServicio) || 1),
        backgroundColor: color,
        borderColor: color,
        extendedProps: { ...r, permitirClick: true } 
      };
    });
}

function inicializarCalendario() {
  const calendarEl = document.getElementById('calendar');
  if (!calendarEl) return;
  if (calendarObj) calendarObj.destroy(); 

  calendarObj = new FullCalendar.Calendar(calendarEl, {
    eventDisplay: 'block',
    initialView: 'dayGridMonth',
    locale: 'es',
    contentHeight: 'auto',
    handleWindowResize: true,
    headerToolbar: { 
      left: 'prev,next today', 
      center: 'title', 
      right: 'dayGridMonth,timeGridWeek,listWeek' 
    },
    events: generarEventosProcesados(),
    
    dateClick: function(info) {
      // Obtener la fecha actual en formato local "YYYY-MM-DD"
      const hoy = new Date();
      const hoyStr = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
      
      // Bloquear si se hace clic en una fecha anterior a hoy
      if (info.dateStr < hoyStr) {
        mostrarToast("No puedes registrar activaciones en días pasados.", "error");
        return;
      }
      
      abrirModalNuevo(info.dateStr);
    },

    eventClick: (info) => {
      const p = info.event.extendedProps;
      
      if (!p.permitirClick) return; 
      
      const esDuenio = (p.correoSolicitante || '').toLowerCase().trim() === currentUser.email;
      
      if (currentUser.role !== 'SUPERADMIN' && !esDuenio) {
        mostrarToast("Solo puedes editar tus propias activaciones.", "error");
        return;
      }

      editarRegistro(p);
    }
  });

  calendarObj.render();

  // 🟢 AJUSTE DE TAMAÑO EN DOS TIEMPOS PARA EVITAR PANTALLA EN BLANCO
  setTimeout(() => { if (calendarObj) calendarObj.updateSize(); }, 150);
  setTimeout(() => { if (calendarObj) calendarObj.updateSize(); }, 400);
}

function agregarFilaActivacion(fecha = '', r = null) {
  const i = contadorFilas++, s = r ? Reservas.servicio(r,catalogo) : null, div = document.createElement('section');
  div.id = `fila_${i}`; div.className = 'fila-activacion reserva-clasica'; div.dataset.original = r ? 'true' : '';
  const servicios = catalogo.filter(c => c.activo || c.id === s?.id);
  div.innerHTML = `<div class="row-heading"><strong>Activación <span class="numero-fila"></span></strong>${r ? '<span class="muted">Registro existente</span>' : `<button type="button" class="text-action" onclick="eliminarFila(${i})">Quitar</button>`}</div>
  ${r && !r.horaInicio ? '<p class="inline-warning">Reserva antigua sin horario. Al guardar, indica inicio y fin; se comprobará la disponibilidad nuevamente.</p>' : ''}
  <div class="fields-grid"><label class="span-2">Nombre del evento<input id="nombreEvento_${i}" maxlength="200" required value="${esc(r?.tipoEvento || '')}"></label>
  <label>Activación<select id="servicio_${i}" onchange="toggleImpresora(${i})" required><option value="">Seleccionar servicio</option>${servicios.map(c => `<option value="${esc(c.id)}" ${c.id === s?.id ? 'selected' : ''}>${esc(c.nombre)}${c.activo ? '' : ' · inactivo'}</option>`).join('')}</select></label>
  </div><div class="schedule-grid">
  <fieldset class="schedule-box"><legend>Inicio</legend><div class="schedule-pair"><label>Fecha<input type="date" id="fechaEvento_${i}" required value="${esc(fecha)}" onchange="cambiarFecha(${i})"></label><label>Hora<input type="time" id="horaInicio_${i}" value="${esc(r?.horaInicio || '')}" onchange="validarDisponibilidad()"></label></div></fieldset>
  <fieldset class="schedule-box"><legend>Fin</legend><div class="schedule-pair"><label>Fecha<input type="date" id="fechaFin_${i}" required value="${esc(r?.fechaFin || (r ? Reservas.sumarDias(fecha,(r.diasServicio || 1)-1) : fecha))}" onchange="validarDisponibilidad()"></label><label>Hora<input type="time" id="horaFin_${i}" value="${esc(r?.horaFin || '')}" onchange="validarDisponibilidad()"></label></div></fieldset>
  </div><p class="schedule-help">Hora de Lima. Si dejas ambas horas vacías, se utilizará 10:00–14:00.</p>
  <div id="divImpresora_${i}" class="print-option ${s?.permiteImpresora ? '' : 'hidden'}"><label><input type="checkbox" id="checkImpresora_${i}" ${r && Reservas.imprime(r) ? 'checked' : ''} onchange="validarDisponibilidad()"> Incluir impresora · el margen bloquea el pack completo</label></div>
  <p id="resumen_${i}" class="resource-preview" aria-live="polite"></p>
  <div id="divCostosUnitario_${i}" class="fields-grid"><label>Centro de costos<input id="costos_${i}" value="${esc(r?.centroCostos || '')}"></label><label class="span-2">Observaciones<textarea id="observaciones_${i}" maxlength="4000">${esc(r?.observaciones || '')}</textarea></label></div>`;
  $('contenedorBloques').append(div); renumerar(); toggleUnificarCostos(); validarDisponibilidad();
}
function renumerar() { document.querySelectorAll('.numero-fila').forEach((e,i) => e.textContent = i+1); }
function eliminarFila(i) { $(`fila_${i}`)?.remove(); renumerar(); validarDisponibilidad(); }
function cambiarFecha(i) { const inicio = $(`fechaEvento_${i}`).value, fin = $(`fechaFin_${i}`); if (!fin.value || fin.value < inicio) fin.value = inicio; validarDisponibilidad(); }
function toggleImpresora(i) {
  const s = catalogo.find(s => s.id === $(`servicio_${i}`).value);
  $(`divImpresora_${i}`).classList.toggle('hidden', !s?.permiteImpresora);
  if (!s?.permiteImpresora) $(`checkImpresora_${i}`).checked = false;
  validarDisponibilidad();
}

// --- CONTROL DE MODALES ---

window.abrirModalNuevo = function(fechaInicial = "") {
  if (!configRecursos.revisado) return mostrarToast("Revisa y guarda Servicios y recursos antes de reservar.","error");
  cerrarModalAdmins(); // Cierra el modal de admins si estaba abierto

  registroEditando = null; idEventoEditando = null; 
  
  const form = document.getElementById('formActivacion');
  if (form) form.reset();
  
  const chk = document.getElementById('chkUnificarCostos');
  if (chk) {
    chk.checked = true;
    if (typeof toggleUnificarCostos === 'function') toggleUnificarCostos();
  }

  const titulo = document.getElementById('modalTitulo');
  if (titulo) titulo.innerText = "Registrar Nueva Solicitud";
  
  const btnG = document.getElementById('btnGuardar');
  if (btnG) btnG.innerText = "Guardar Solicitud";
  
  const solicita = document.getElementById('solicita');
  if (solicita) solicita.value = (typeof currentUser !== 'undefined' && currentUser) ? currentUser.name : '';
  
  const contenedorEdic = document.getElementById('contenedorEdicion');
  if (contenedorEdic) contenedorEdic.classList.add('hidden');
  
  const btnCanc = document.getElementById('btnCancelar');
  if (btnCanc) btnCanc.classList.add('hidden');
  
  const contenedorBloques = document.getElementById('contenedorBloques');
  if (contenedorBloques) contenedorBloques.innerHTML = "";
  
  contadorFilas = 0;
  if (typeof agregarFilaActivacion === 'function') {
    agregarFilaActivacion(fechaInicial);
  }
  
  abrirModal();
};

window.abrirModal = function() {
  const overlay = document.getElementById('modalOverlay');
  const box = document.getElementById('modalBox');
  if (!overlay) return;
  overlay.removeAttribute('style');
  overlay.classList.remove('hidden');
  setTimeout(() => {
    overlay.classList.remove('opacity-0');
    box?.classList.remove('scale-95');
  }, 10);
};

window.cerrarModal = function() {
  if (guardando) return;
  const overlay = document.getElementById('modalOverlay');
  const box = document.getElementById('modalBox');
  if (!overlay) return;
  overlay.classList.add('opacity-0');
  box?.classList.add('scale-95');
  setTimeout(() => overlay.classList.add('hidden'), 300);
};

// --- GESTIÓN DE ADMINS (CÓDIGO CORREGIDO Y SEGURO) ---

// --- GESTIÓN DE ADMINS (CORREGIDO) ---

window.abrirModalAdmins = function() {
  const modal = document.getElementById('modalAdminsOverlay');
  if (!modal) return;
  
  document.body.appendChild(modal);
  modal.classList.remove('hidden');
  modal.style.cssText = "display: flex !important; position: fixed !important; inset: 0 !important; z-index: 99999 !important; background-color: rgba(0,0,0,0.5) !important;";
  
  renderizarListaAdmins();
};

window.cerrarModalAdmins = function() {
  const modal = document.getElementById('modalAdminsOverlay');
  if (modal) {
    modal.style.cssText = "";
    modal.classList.add('hidden');
  }
};

function renderizarListaAdmins() {
  const lista = document.getElementById('listaAdmins');
  if (!lista) return;
  
  if (listaAdmins.length === 0) {
    lista.innerHTML = `<li class="py-2 text-gray-400 text-center">No hay administradores</li>`;
    return;
  }

  lista.innerHTML = listaAdmins.map(adm => `
    <li class="py-2 flex justify-between items-center border-b border-gray-100 text-xs">
      <span>${adm}</span>
      ${adm !== 'mtello@esan.edu.pe' ? `<button onclick="eliminarAdmin('${adm}')" class="text-red-500 font-bold hover:underline">Eliminar</button>` : '<span class="text-gray-400 font-bold">Principal</span>'}
    </li>
  `).join('');
}

window.agregarAdmin = async function() {
  const input = document.getElementById('nuevoAdminEmail');
  const email = input.value.trim().toLowerCase();
  
  if (!email.endsWith('@esan.edu.pe')) {
    return mostrarToast("Debe ser un correo @esan.edu.pe", "error");
  }

  try {
    // 1. Agregar a la lista local en memoria inmediatamente
    if (!listaAdmins.includes(email)) {
      listaAdmins.push(email);
      renderizarListaAdmins();
    }
    input.value = '';

    // 2. Persistir en Google Apps Script
    await fetchActivacionesClasico(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'add_admin', email: email })
    });

    limpiarCacheLocal();
    mostrarToast("Administrador agregado", "exito");
  } catch (err) {
    console.error("Error al agregar admin:", err);
    mostrarToast("Error al agregar administrador", "error");
  }
};

window.eliminarAdmin = async function(email) {
  if (!confirm(`¿Eliminar a ${email} de los administradores?`)) return;

  try {
    // 1. Quitar de la memoria local de inmediato
    listaAdmins = listaAdmins.filter(a => a.toLowerCase() !== email.toLowerCase());
    renderizarListaAdmins();

    // 2. Enviar petición al servidor
    await fetchActivacionesClasico(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'remove_admin', email: email })
    });

    limpiarCacheLocal();
    mostrarToast("Administrador eliminado", "exito");
  } catch (err) {
    console.error("Error al eliminar admin:", err);
    mostrarToast("Error al eliminar administrador", "error");
  }
};

// --- GUARDADO DE SOLICITUDES ---
$('formActivacion').addEventListener('submit', e => {
  e.preventDefault(); if (guardando || !validarDisponibilidad()) return;
  datosPendientesGuardar = leerFilas(); if (!datosPendientesGuardar.length) return;
  requestId = crypto.randomUUID();
  $('listaConfirmacion').innerHTML = datosPendientesGuardar.map(r => {
    const t = Reservas.tramo(r,catalogo,configRecursos);
    return `<article class="confirm-card"><strong>${esc(r.tipoEvento)}</strong><p>${esc(r.tipoServicio)}</p><p>Evento: ${esc(r.fecha)} ${esc(r.horaInicio)} → ${esc(r.fechaFin)} ${esc(r.horaFin)}</p><p>${t.tablets} tablet(s)${t.impresoras ? ' + 1 impresora' : ''}</p><p>Equipos ocupados: ${esc(formato(t.inicio))} → ${esc(formato(t.fin))}</p></article>`;
  }).join('');
  $('modalConfirmacion').classList.remove('hidden','opacity-0'); $('modalConfirmacionBox').classList.remove('scale-95');
  $('btnConfirmarGuardado').textContent = 'Confirmar reserva'; $('btnConfirmarGuardado').disabled = false;
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && calendarObj) {
    calendarObj.updateSize();
  }
});


// --- VALIDACIÓN EN TIEMPO REAL DE IMPRESORAS ---
function obtenerDiaIndex(fechaStr) {
  if (!fechaStr) return null;
  const parts = fechaStr.split('T')[0].split('-');
  if (parts.length !== 3) return null;
  return Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86400000);
}

window.validarImpresorasEnTiempoReal = function(){ return validarDisponibilidad(); };
window.toggleUnificarCostos = function() {
  const chkElement = document.getElementById('chkUnificarCostos');
  if (!chkElement) return;

  const unificado = chkElement.checked;
  const contenedorGeneral = document.getElementById('contenedorCostosGeneral');
  
  if(contenedorGeneral) {
    contenedorGeneral.classList.toggle('opacity-50', !unificado);
  }
  
  const costoGeneral = document.getElementById('costos');
  const obsGeneral = document.getElementById('observaciones');
  if(costoGeneral) costoGeneral.disabled = !unificado;
  if(obsGeneral) obsGeneral.disabled = !unificado;

  const filas = document.getElementById('contenedorBloques').children;
  for (let i = 0; i < filas.length; i++) {
    const index = filas[i].id.split('_')[1];
    const divUnitario = document.getElementById(`divCostosUnitario_${index}`);
    const inputCosto = document.getElementById(`costos_${index}`);
    const inputObs = document.getElementById(`observaciones_${index}`);
    
    if (divUnitario && inputCosto && inputObs) {
      divUnitario.classList.toggle('opacity-50', unificado);
      inputCosto.disabled = unificado;
      inputObs.disabled = unificado;
    }
  }
};

window.manejarCambioFecha = function(index) {
  const inputFecha = document.getElementById(`fechaEvento_${index}`);
  const selectServicio = document.getElementById(`servicio_${index}`);

  if (inputFecha && selectServicio) {
    if (inputFecha.value) {
      selectServicio.disabled = false;
    } else {
      selectServicio.disabled = true;
      selectServicio.value = "";
      toggleImpresora(index);
    }
  }
  validarImpresorasEnTiempoReal();
};

function calcularCostoServicio(tipoServicio) {
  if (tipoServicio === 'Foto Booth') {
    return 600;
  }
  return 899;
}

// --- LÓGICA DE CONFIRMACIÓN DE GUARDADO ---
function cerrarModalConfirmacion() { if (!guardando) $('modalConfirmacion').classList.add('hidden'); }
$('btnConfirmarGuardado').addEventListener('click', async () => {
  if (guardando) return; guardando = true; const btn = $('btnConfirmarGuardado'); btn.disabled = true; btn.textContent = 'Guardando…';
  let exito = false;
  try {
    const r = await ApiActivaciones.llamar(idEventoEditando ? 'update' : 'create_multiple',{items:datosPendientesGuardar,requestId});
    exito = true; $('modalConfirmacion').classList.add('hidden'); $('modalOverlay').classList.add('hidden');
    mostrarToast(r.alertaCorreo || 'Reserva guardada.');
    try { await cargarDatosDesdeGoogle(); } catch(e) { mostrarToast('Se guardó, pero no se pudo actualizar la vista: ' + e.message,'error'); }
  } catch(e) { mostrarToast(e.message,'error'); }
  finally { guardando = false; btn.disabled = false; btn.textContent = exito ? 'Confirmar reserva' : 'Reintentar'; }
});
async function cancelarRegistro() {
  if (!registroEditando || !confirm('¿Cancelar esta reserva y liberar sus equipos?')) return;
  const btn = $('btnCancelar'); btn.disabled = true;
  try { await ApiActivaciones.llamar('cancel',{numEvento:idEventoEditando,version:registroEditando.version}); cerrarModal(); await cargarDatosDesdeGoogle(); mostrarToast('Reserva cancelada.'); }
  catch(e) { mostrarToast(e.message,'error'); } finally { btn.disabled = false; }
}

// 5. BOTÓN ACTUALIZAR
window.actualizarCalendario = async function() {
  limpiarCacheLocal();
  await cargarDatosDesdeGoogle(true);
  mostrarToast("Calendario actualizado correctamente", "exito");
};

// 🟢 DENTRO DE DOMContentLoaded EN script.js:
document.addEventListener('DOMContentLoaded', async () => {

  // Escuchadores para los 3 filtros en tiempo real
  document.getElementById('buscadorTexto')?.addEventListener('input', aplicarFiltros);
  document.getElementById('filtroArea')?.addEventListener('change', aplicarFiltros);
  document.getElementById('filtroServicio')?.addEventListener('change', aplicarFiltros);

  // Lógica de sesión existente...
  const sesion = sessionStorage.getItem('currentUser');
  if (sesion && sessionStorage.getItem('activaciones_id_token')) {
    currentUser = JSON.parse(sesion);
    document.getElementById('loginScreen')?.classList.add('hidden');
    document.getElementById('mainHeader')?.classList.remove('hidden');
    document.getElementById('mainContent')?.classList.remove('hidden');
    
    const elemNombre = document.getElementById('userNombre');
    if (elemNombre) elemNombre.innerText = currentUser.name || currentUser.email;

    const solicitaInput = document.getElementById('solicita');
    if (solicitaInput) solicitaInput.value = currentUser.name || '';

    await cargarDatosDesdeGoogle();
  }
});

window.alternarVista = function(vista) {
  const contCalendario = document.getElementById('calendarContainer');
  const contDashboard = document.getElementById('dashboardContainer'); // Asegúrate de tener este contenedor
  const btnDash = document.getElementById('btnDashboard');
  const btnCal = document.getElementById('btnCalendario');

  if (vista === 'dashboard') {
    if (contCalendario) contCalendario.classList.add('hidden');
    if (contDashboard) contDashboard.classList.remove('hidden');
    if (btnDash) btnDash.classList.add('hidden');
    if (btnCal) btnCal.classList.remove('hidden');
  } else {
    if (contDashboard) contDashboard.classList.add('hidden');
    if (contCalendario) contCalendario.classList.remove('hidden');
    if (btnCal) btnCal.classList.add('hidden');
    if (btnDash) btnDash.classList.remove('hidden');

    // Re-renderizado obligatorio del calendario
    if (calendarObj) {
      setTimeout(() => {
        calendarObj.updateSize();
      }, 50);
    }
  }
};

// 🟢 UNIFICADO AL FINAL DE SCRIPT.JS: Recalcula dimensiones al regresar de otra página o pestaña
window.addEventListener('pageshow', () => {
  setTimeout(() => {
    if (calendarObj) {
      calendarObj.updateSize();
    }
  }, 300);
});

// 🟢 REAPLICA LOS FILTROS EN EL CALENDARIO EN TIEMPO REAL
window.aplicarFiltros = function() {
  if (!calendarObj) return;
  calendarObj.removeAllEventSources();
  calendarObj.addEventSource(generarEventosProcesados());
};

// 🟢 RECARGA FORZADA: Borra la memoria local y pide datos frescos a Google Sheets
window.forzarActualizacion = async function() {
  localStorage.removeItem('dashboard_cache');
  localStorage.removeItem('dashboard_cache_time');
  
  // Limpia el calendario en pantalla de inmediato
  if (calendarObj) {
    calendarObj.removeAllEvents();
  }
  
  await cargarDatosDesdeGoogle(true);
  mostrarToast("Datos sincronizados con Google Sheets", "exito");
};


function editarRegistro(r) {
  registroEditando = r; idEventoEditando = r.numEvento; contadorFilas = 0;
  $('formActivacion').reset(); $('chkUnificarCostos').checked = true; $('contenedorBloques').replaceChildren();
  $('modalTitulo').textContent = `Reserva #${r.numEvento}`; $('btnGuardar').textContent = 'Revisar cambios';
  $('solicita').value = r.solicita; $('area').value = r.area; $('costos').value = r.centroCostos; $('observaciones').value = r.observaciones;
  $('contenedorEdicion').classList.toggle('hidden', currentUser.role !== 'SUPERADMIN');
  $('btnCancelar').classList.toggle('hidden', r.estado === 'Cancelado');
  $('tablet').value = r.tablet || ''; $('fotos').value = r.cantFotos ?? ''; $('link').value = r.link || '';
  agregarFilaActivacion(r.fecha, r); toggleUnificarCostos(); abrirModal();
}
function leerFilas() {
  return [...$('contenedorBloques').children].map(fila => {
    const i = fila.id.split('_')[1], s = catalogo.find(s => s.id === $(`servicio_${i}`).value), original = fila.dataset.original ? registroEditando : null;
    if (!s) throw new Error('Selecciona el servicio de cada activación.');
    const imp = $(`checkImpresora_${i}`).checked, fecha = $(`fechaEvento_${i}`).value, fechaFin = $(`fechaFin_${i}`).value;
    const hi = $(`horaInicio_${i}`).value, hf = $(`horaFin_${i}`).value;
    if (!!hi !== !!hf) throw new Error('Completa ambas horas o deja ambas vacías para usar 10:00–14:00.');
    const horaInicio = hi || '10:00', horaFin = hf || '14:00';
    const mismo = original && original.horaInicio && (Reservas.servicio(original,catalogo)||{}).id === s.id && Reservas.imprime(original) === imp && original.fecha === fecha && (original.fechaFin || original.fecha) === fechaFin && original.horaInicio === horaInicio && original.horaFin === horaFin;
    return {numEvento: original?.numEvento ?? null, version: original?.version ?? 0, tipoEvento:$(`nombreEvento_${i}`).value.trim(), area:$('area').value,
      solicita:original?.solicita || currentUser.name, correoSolicitante:original?.correoSolicitante || currentUser.email,
      servicioId:s.id, tipoServicio:s.id === 'fotogift' ? (imp ? 'Foto Gif Impresión' : 'Foto Gif Virtual') : s.nombre,
      conImpresora:imp, fecha, fechaFin, horaInicio, horaFin, estado:original?.estado === 'Cancelado' ? 'Cancelado' : 'Pendiente',
      tabletsReservadas: mismo && original.tabletsReservadas != null ? original.tabletsReservadas : s.tablets,
      margenAntes:imp ? (mismo && original.margenAntes != null ? original.margenAntes : configRecursos.margenAntes) : 0,
      margenDespues:imp ? (mismo && original.margenDespues != null ? original.margenDespues : configRecursos.margenDespues) : 0,
      centroCostos:$('chkUnificarCostos').checked ? $('costos').value : $(`costos_${i}`).value,
      observaciones:$('chkUnificarCostos').checked ? $('observaciones').value : $(`observaciones_${i}`).value,
      tablet:original ? $('tablet').value : '', cantFotos:original ? $('fotos').value : '', link:original ? $('link').value : ''};
  });
}
function validarDisponibilidad() {
  try {
    const items = leerFilas();
    items.forEach((r,idx) => {
      const t = Reservas.tramo(r,catalogo,configRecursos), i = $('contenedorBloques').children[idx].id.split('_')[1];
      $(`resumen_${i}`).textContent = `${t.tablets} tablet(s)${t.impresoras ? ' + 1 impresora' : ''} · Ocupación: ${formato(t.inicio)} → ${formato(t.fin)}${r.estado === 'Cancelado' ? ' · Cancelada: no ocupa equipos' : ''}`;
    });
    Reservas.validarLote(registrosCargados,items,catalogo,configRecursos);
    $('avisoDisponibilidad').textContent = items.length ? 'Horario disponible según la última sincronización. Se verificará nuevamente al guardar.' : 'Añade al menos una activación.';
    $('avisoDisponibilidad').className = 'availability'; return true;
  } catch(e) { $('avisoDisponibilidad').textContent = e.message; $('avisoDisponibilidad').className = 'availability availability-warning'; return false; }
}
function abrirCatalogo() {
  catalogoBorrador = JSON.parse(JSON.stringify(catalogo)); revisionBorrador = configRecursos.revision;
  ['tabletsTotal','impresorasTotal','margenAntes','margenDespues'].forEach(k => $('cfg_'+k).value = configRecursos[k]);
  renderizarEditorCatalogo(); $('modalCatalogo').classList.remove('hidden');
}
function cerrarCatalogo() { $('modalCatalogo').classList.add('hidden'); }
function recogerEditor() {
  document.querySelectorAll('[data-editor-servicio]').forEach(f => {
    const s = catalogoBorrador.find(s => s.id === f.dataset.editorServicio);
    ['nombre','descripcion','color','tablets','costo','sustentoUrl'].forEach(k => s[k] = f.querySelector(`[data-campo="${k}"]`).value);
    s.activo = f.querySelector('[data-campo="activo"]').checked; s.permiteImpresora = f.querySelector('[data-campo="permiteImpresora"]').checked;
  });
}
function renderizarEditorCatalogo() {
  $('editorCatalogo').innerHTML = catalogoBorrador.map(s => `<fieldset data-editor-servicio="${esc(s.id)}" class="catalog-editor"><legend>${esc(s.nombre)}</legend><div class="fields-grid">
    <label class="span-2">Nombre<input data-campo="nombre" value="${esc(s.nombre)}" maxlength="100" required></label><label>Color<input type="color" data-campo="color" value="${esc(s.color)}" required></label>
    <label class="span-3">Descripción<textarea data-campo="descripcion" maxlength="2000">${esc(s.descripcion)}</textarea></label>
    <label>Tablets por activación<input type="number" data-campo="tablets" min="1" max="10000" step="1" value="${s.tablets}" required></label>
    <label>Valor referencial (S/)<input type="number" data-campo="costo" min="0" step="0.01" max="10000000" value="${s.costo}" required></label>
    <label class="span-3">Enlace de sustento<input type="url" data-campo="sustentoUrl" value="${esc(s.sustentoUrl)}" placeholder="https://…"></label></div>
    <div class="checkbox-row"><label><input type="checkbox" data-campo="activo" ${s.activo ? 'checked' : ''}> Disponible para nuevas reservas</label><label><input type="checkbox" data-campo="permiteImpresora" ${s.permiteImpresora ? 'checked' : ''}> Ofrece impresión opcional</label></div><small class="muted">ID permanente: ${esc(s.id)}. Para retirarlo, desactívalo; su historial se conserva.</small></fieldset>`).join('');
}
function nuevoServicio() {
  recogerEditor(); catalogoBorrador.push({id:'servicio-'+crypto.randomUUID(),nombre:'Nueva activación',descripcion:'',color:'#0D9488',tablets:1,costo:0,sustentoUrl:'',activo:true,permiteImpresora:false,alias:[]}); renderizarEditorCatalogo();
  $('editorCatalogo').lastElementChild.scrollIntoView({behavior:'smooth',block:'center'});
}
$('formCatalogo').addEventListener('submit', async e => {
  e.preventDefault(); recogerEditor(); const btn = $('guardarCatalogo'); btn.disabled = true;
  try {
    const config = {}; ['tabletsTotal','impresorasTotal','margenAntes','margenDespues'].forEach(k => config[k]=Number($('cfg_'+k).value));
    await ApiActivaciones.llamar('save_catalog',{catalogo:catalogoBorrador,config,revision:revisionBorrador});
    cerrarCatalogo(); await cargarDatosDesdeGoogle(); mostrarToast('Servicios y recursos guardados.');
  } catch(e) { mostrarToast(e.message,'error'); } finally { btn.disabled = false; }
});
