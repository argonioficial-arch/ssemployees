const $ = s => document.querySelector(s);
const root = $('#root');
let role = null, view = 'inicio', arg = null, db = {}, actions = {};
const owner = () => role === 'owner';
let toastT;
function toast(m, err) { const t = $('#toast'); t.textContent = m; t.className = err ? 'err' : ''; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => t.style.display = 'none', err ? 7000 : 2500) }
const form = f => Object.fromEntries(new FormData(f));
const opts = (map, cur) => Object.entries(map).map(([k, v]) => h`<option value="${k}" ${k === cur ? h`selected` : ''}>${v}</option>`);
const clientOpts = cur => [h`<option value="">— Sin cliente —</option>`, ...db.clients.map(c => h`<option value="${c.id}" ${c.id === cur ? h`selected` : ''}>${c.name}</option>`)];
const clientName = id => db.clients.find(c => c.id === id)?.name || 'Sin cliente';
const orderTotal = o => conIva(subtotal(db.lines.filter(l => l.order_id === o.id)), o.tax_rate);
const today = () => new Date().toLocaleDateString('sv-SE');

async function load() {
  const [clients, orders, lines, catalog, finance] = await Promise.all([
    api.list('studio_clients', 'select=*&order=name,id'), api.list('studio_orders', 'select=*&order=number.desc'),
    api.list('studio_order_lines', 'select=*&order=id'), api.list('studio_catalog', 'select=*&order=sort_order,id'),
    owner() ? api.list('studio_finance', 'select=*&order=entry_date.desc,id') : []]);
  db = { clients, orders, lines, catalog, finance };
}
async function go(v, a = null) {
  view = v; arg = a;
  try { await load(); await draw() } catch (e) { toast(e.message, true) }
}

function loginScreen(msg = '') {
  root.innerHTML = h`<form class="login card" id="lf"><h2>Sintaxis Studio</h2>
    <label>Email<input name="email" type="email" required autocomplete="username"></label>
    <label>Contraseña<input name="pass" type="password" required minlength="8" autocomplete="current-password"></label>
    <button class="p">Entrar</button> <button type="button" id="su">Crear cuenta</button><p class="mut">${msg}</p></form>`;
  const f = $('#lf');
  const run = async fn => { try { const d = form(f); await fn(d.email, d.pass); if (api.session) await start(); else loginScreen('Revisa tu correo para confirmar la cuenta y luego entra.') } catch (e) { toast(e.message, true) } };
  f.onsubmit = e => { e.preventDefault(); run(api.login) };
  $('#su').onclick = () => f.reportValidity() && run(api.signup);
}
async function start() {
  if (!api.session) return loginScreen();
  try {
    const me = await api.list('studio_staff', 'select=role&user_id=eq.' + api.session.user.id);
    role = me[0]?.role;
    if (!role) { await api.logout(); return loginScreen('Tu cuenta no forma parte del equipo. Pide a un propietario que te añada en «Equipo».') }
    await go('inicio');
  } catch (e) { loginScreen(e.message) }
}

async function draw() {
  const nav = { inicio: 'Inicio', calc: 'Calculadora', ssmobile: 'SSMobile', pedidos: 'Pedidos', clientes: 'Clientes', ...(owner() ? { finanzas: 'Finanzas' } : {}), catalogo: 'Catálogo', ...(owner() ? { equipo: 'Equipo' } : {}) };
  root.innerHTML = h`<div class="shell"><aside><h1>Sintaxis <span>Studio</span></h1>
    ${Object.entries(nav).map(([k, v]) => h`<button data-nav="${k}" class="${k === view || (k === 'pedidos' && view === 'pedido') || (k === 'clientes' && view === 'cliente') ? 'on' : ''}">${v}</button>`)}
    <div class="me">${api.session.user.email}<br>${owner() ? 'Propietario' : 'Equipo'}</div><button data-act="reload">Actualizar datos</button><button data-act="logout">Cerrar sesión</button></aside><main id="main"></main></div>`;
  actions = {};
  await views[view]($('#main'));
}
document.addEventListener('click', async e => {
  const n = e.target.closest('[data-nav]'); if (n) return go(n.dataset.nav);
  const a = e.target.closest('[data-act]'); if (!a || a.disabled) return;
  const name = a.dataset.act;
  try {
    if (name === 'logout') { await api.logout(); return loginScreen() }
    if (name === 'reload') { await go(view, arg); return toast('Datos actualizados') }
    a.disabled = true; await actions[name]?.(a.dataset.id, a);
  } catch (err) { toast(err.message, true) } finally { a.disabled = false }
});
function onSubmit(sel, fn) {
  const f = $(sel); if (!f) return;
  f.onsubmit = async e => { e.preventDefault(); const b = e.submitter; if (b) b.disabled = true; try { await fn(form(f), f) } catch (err) { toast(err.message, true) } if (b) b.disabled = false };
}

const ordersTable = list => list.length ? h`<table><tr><th>Nº</th><th>Pedido</th><th>Cliente</th><th>Estado</th><th>Pago</th><th>Entrega</th><th class="r">Total</th></tr>
  ${list.map(o => h`<tr data-act="open" data-id="${o.id}"><td>#${o.number}</td><td>${o.title} ${o.source === 'store' ? h`<span class="tag">Tienda</span>` : ''}</td><td>${clientName(o.client_id)}</td><td><span class="tag">${ESTADOS[o.status]}</span></td><td>${PAGOS[o.payment_status]}</td><td>${fecha(o.due_date)}</td><td class="r">${eur(orderTotal(o))}</td></tr>`)}</table>` : h`<p class="mut">No hay pedidos.</p>`;

let quote = { service: 'web', extras: {}, mant: false, custom: [], discount: 0, tax: 21, client: '', title: '', due: '' };
function quoteData() {
  const items = db.catalog.filter(c => c.active), svc = items.find(c => c.kind === 'service' && (c.slug || c.id) === quote.service) || items.find(c => c.kind === 'service');
  const key = svc ? svc.slug || svc.id : '';
  const extras = items.filter(c => c.kind === 'extra' && c.slug?.startsWith(key + '.'));
  const loose = items.filter(c => c.kind === 'radio' || (c.kind === 'extra' && !c.slug?.includes('.')));
  const mant = items.find(c => c.slug === key + '.mant');
  const line = (c, q) => ({ catalog_id: c.id, description: c.name, quantity: q, unit_price: Number(c.price) });
  const lines = [...(svc ? [line(svc, 1)] : []), ...[...extras, ...loose].filter(c => quote.extras[c.id] > 0).map(c => line(c, quote.extras[c.id])),
    ...quote.custom.map(c => ({ catalog_id: null, ...c }))];
  const gross = subtotal(lines), disc = Math.round(gross * Math.min(100, Math.max(0, quote.discount))) / 100;
  if (disc > 0) lines.push({ catalog_id: null, description: `Descuento ${quote.discount} %`, quantity: 1, unit_price: -disc });
  return { items, svc, key, extras, loose, mant, lines, base: subtotal(lines) };
}

const views = {
  inicio(m) {
    const open = db.orders.filter(o => ['accepted', 'in_progress', 'review'].includes(o.status));
    const month = today().slice(0, 7), sum = k => db.finance.filter(f => f.kind === k && f.entry_date.startsWith(month)).reduce((a, f) => a + Number(f.amount), 0);
    const due = db.orders.filter(o => o.due_date && o.due_date < today() && !['delivered', 'cancelled'].includes(o.status));
    const stat = (t, v) => h`<div class="card stat"><span>${t}</span><b>${v}</b></div>`;
    m.innerHTML = h`<h2>Inicio</h2><div class="grid">${stat('Proyectos activos', open.length)}${stat('Presupuestos pendientes', db.orders.filter(o => o.status === 'quote').length)}${stat('Fuera de plazo', due.length)}
      ${owner() ? [stat('Ingresos del mes', eur(sum('income'))), stat('Gastos del mes', eur(sum('expense'))), stat('Balance del mes', eur(sum('income') - sum('expense')))] : ''}</div>
      <div class="card"><h3>Proyectos activos</h3>${ordersTable(open)}</div>`;
    actions.open = id => go('pedido', id);
  },

  calc(m) {
    const paint = () => {
      const d = quoteData(); quote.service = d.key;
      const row = c => h`<div class="chk"><span>${c.name}</span><b>${eur(c.price)}</b><input type="number" min="0" step="1" style="width:70px" data-q="${c.id}" value="${quote.extras[c.id] || 0}" aria-label="Cantidad de ${c.name}"></div>`;
      m.innerHTML = h`<h2>Calculadora de precios</h2><div class="two"><div>
        <div class="card"><label>Servicio<select id="svc">${d.items.filter(c => c.kind === 'service').map(c => h`<option value="${c.slug || c.id}" ${c === d.svc ? h`selected` : ''}>${c.name} · ${eur(c.price)}</option>`)}</select></label></div>
        <div class="card"><h3>Extras (cantidad)</h3>${d.extras.length ? d.extras.map(row) : h`<p class="mut">Este servicio no tiene extras.</p>`}</div>
        <div class="card"><h3>Radios y otros</h3>${d.loose.map(row)}</div>
        <form class="card grid" id="cf"><label>Concepto libre<input name="description" required></label><label>Cantidad<input name="quantity" type="number" min="0.01" step="0.01" value="1" required></label><label>Precio sin IVA<input name="unit_price" type="number" min="0" step="0.01" required></label><button>Añadir línea</button></form></div>
        <div><div class="card"><h3>Resumen</h3><table>${d.lines.map(l => h`<tr><td>${l.quantity} × ${l.description}</td><td class="r">${eur(l.quantity * l.unit_price)}</td></tr>`)}</table>
        ${quote.custom.length ? h`<button data-act="clearCustom">Quitar líneas libres</button>` : ''}
        <div class="grid"><label>Descuento %<input id="discount" type="number" min="0" max="100" value="${quote.discount}"></label><label>IVA %<input id="tax" type="number" min="0" value="${quote.tax}"></label></div>
        <p>Base: ${eur(d.base)} · IVA: ${eur(conIva(d.base, quote.tax) - d.base)}</p><div class="total">${eur(conIva(d.base, quote.tax))}</div>
        ${d.mant ? h`<label class="chk"><input type="checkbox" id="mant" ${quote.mant ? h`checked` : ''}>Mantenimiento opcional: ${eur(d.mant.price)}/mes + IVA${d.key === 'sistema' ? ' (desde)' : ''}</label>` : ''}</div>
        <form class="card" id="sf"><label>Cliente<select name="client">${clientOpts(quote.client)}</select></label><label>Nombre del proyecto<input name="title" required value="${quote.title}"></label><label>Fecha de entrega<input name="due" type="date" value="${quote.due}"></label><br><button class="p">Guardar presupuesto</button></form></div></div>`;
      const bind = (id, fn) => { const el = $(id); if (el) el.onchange = () => { fn(el); paint() } };
      bind('#svc', el => { quote.service = el.value; quote.extras = {}; quote.mant = false });
      bind('#discount', el => quote.discount = Number(el.value)); bind('#tax', el => quote.tax = Math.max(0, Number(el.value))); bind('#mant', el => quote.mant = el.checked);
      m.querySelectorAll('[data-q]').forEach(el => el.onchange = () => { quote.extras[el.dataset.q] = Math.max(0, Math.floor(Number(el.value))); paint() });
      $('#sf').oninput = () => Object.assign(quote, form($('#sf')));
      onSubmit('#cf', f => { quote.custom.push({ description: f.description, quantity: Number(f.quantity), unit_price: Number(f.unit_price) }); paint() });
      onSubmit('#sf', async f => {
        const q = quoteData(); if (!q.lines.length) throw new Error('El presupuesto está vacío');
        const [o] = await api.insert('studio_orders', { client_id: f.client || null, title: f.title, status: 'quote', tax_rate: quote.tax, due_date: f.due || null });
        try { await api.insert('studio_order_lines', q.lines.map(l => ({ ...l, order_id: o.id }))) }
        catch (e) { await api.remove('studio_orders', 'id=eq.' + o.id); throw e }
        if (quote.mant && q.mant) await api.insert('studio_order_updates', { order_id: o.id, visible_to_client: true, message: `Mantenimiento opcional: ${q.key === 'sistema' ? 'desde ' : ''}${eur(q.mant.price)}/mes + IVA (no incluido en el total).` });
        quote = { service: 'web', extras: {}, mant: false, custom: [], discount: 0, tax: 21, client: '', title: '', due: '' };
        await go('pedido', o.id); toast('Presupuesto guardado');
      });
    };
    actions.clearCustom = () => { quote.custom = []; paint() };
    paint();
  },

  pedidos(m) {
    m.innerHTML = h`<h2>Pedidos y proyectos</h2><form class="card grid" id="nf"><label>Nuevo pedido manual<input name="title" required placeholder="Nombre del pedido"></label><label>Cliente<select name="client">${clientOpts()}</select></label><button class="p">Crear pedido</button></form>
      <div class="card"><div class="bar"><input id="s" placeholder="Buscar por nombre, cliente o número"><select id="st"><option value="">Todos los estados</option>${opts(ESTADOS)}</select></div><div id="list"></div></div>`;
    const paint = () => { const s = $('#s').value.toLowerCase(), st = $('#st').value;
      $('#list').innerHTML = ordersTable(db.orders.filter(o => (!st || o.status === st) && `#${o.number} ${o.title} ${clientName(o.client_id)}`.toLowerCase().includes(s))) };
    $('#s').oninput = paint; $('#st').onchange = paint; paint();
    actions.open = id => go('pedido', id);
    onSubmit('#nf', async f => { const [o] = await api.insert('studio_orders', { title: f.title, client_id: f.client || null }); await go('pedido', o.id) });
  },

  async pedido(m) {
    const o = db.orders.find(x => x.id === arg); if (!o) return go('pedidos');
    const lines = db.lines.filter(l => l.order_id === o.id), ups = await api.list('studio_order_updates', `select=*&order=created_at.desc&order_id=eq.${o.id}`);
    const base = subtotal(lines), total = conIva(base, o.tax_rate);
    const paid = db.finance.filter(f => f.order_id === o.id).reduce((a, f) => a + (f.kind === 'income' ? 1 : -1) * Number(f.amount), 0);
    m.innerHTML = h`<div class="bar"><button data-nav="pedidos">← Pedidos</button><h2 class="sp" style="margin:0">Pedido #${o.number}</h2><button data-act="pdf">Imprimir / PDF</button><button class="d" data-act="del">Borrar</button></div>
      <form class="card grid" id="of"><label>Título<input name="title" required value="${o.title}"></label><label>Cliente<select name="client_id">${clientOpts(o.client_id)}</select></label><label>Estado<select name="status">${opts(ESTADOS, o.status)}</select></label><label>Pago<select name="payment_status">${opts(PAGOS, o.payment_status)}</select></label><label>IVA %<input name="tax_rate" type="number" min="0" step="0.01" value="${o.tax_rate}"></label><label>Entrega<input name="due_date" type="date" value="${o.due_date || ''}"></label><button class="p">Guardar cambios</button></form>
      <p class="mut">El cliente ve este pedido en la web de seguimiento si tiene la cuenta vinculada y el estado no es «Borrador».</p>
      <div class="two"><div class="card"><h3>Conceptos</h3><table>${lines.map(l => h`<tr><td>${l.quantity} × ${l.description}</td><td class="r">${eur(l.unit_price)}</td><td class="r">${eur(l.quantity * l.unit_price)}</td><td class="r"><button class="d" data-act="delLine" data-id="${l.id}" aria-label="Quitar">✕</button></td></tr>`)}</table>
        <p class="r">Base ${eur(base)} · <b>Total ${eur(total)}</b></p><form class="grid" id="lf2"><label>Concepto<input name="description" required></label><label>Cantidad<input name="quantity" type="number" min="0.01" step="0.01" value="1" required></label><label>Precio sin IVA<input name="unit_price" type="number" step="0.01" required></label><button>Añadir</button></form>
        ${owner() ? h`<hr><h3>Cobros</h3><p>Cobrado: ${eur(paid)}</p><form class="grid" id="pf"><label>Importe cobrado<input name="amount" type="number" min="0.01" step="0.01" value="${Math.max(0, total - paid).toFixed(2)}" required></label><button>Registrar cobro</button></form>` : ''}</div>
      <div class="card"><h3>Seguimiento</h3><form id="uf"><label>Nuevo avance o nota<textarea name="message" rows="3" required></textarea></label><label class="chk"><input type="checkbox" name="visible">Visible para el cliente</label><button>Publicar</button></form>
        ${ups.map(u => h`<hr><div><span class="mut">${fecha(u.created_at)} · ${u.visible_to_client ? 'Visible para el cliente' : 'Interna'}</span><div>${u.message}</div><button class="d" data-act="delUp" data-id="${u.id}">Borrar</button></div>`)}</div></div>`;
    const again = async msg => { await go('pedido', o.id); if (msg) toast(msg) };
    onSubmit('#of', async f => { await api.update('studio_orders', 'id=eq.' + o.id, { ...f, client_id: f.client_id || null, due_date: f.due_date || null, tax_rate: Number(f.tax_rate) }); await again('Guardado') });
    onSubmit('#lf2', async f => { await api.insert('studio_order_lines', { order_id: o.id, description: f.description, quantity: Number(f.quantity), unit_price: Number(f.unit_price) }); await again() });
    onSubmit('#uf', async f => { await api.insert('studio_order_updates', { order_id: o.id, message: f.message, visible_to_client: !!f.visible }); await again('Publicado') });
    onSubmit('#pf', async f => {
      const amount = Number(f.amount);
      await api.insert('studio_finance', { kind: 'income', amount, concept: `Cobro pedido #${o.number}`, order_id: o.id, entry_date: today() });
      await api.update('studio_orders', 'id=eq.' + o.id, { payment_status: Math.round((paid + amount) * 100) >= Math.round(total * 100) ? 'paid' : 'partial' });
      await again('Cobro registrado');
    });
    actions.delLine = async id => { if (confirm('¿Quitar este concepto?')) { await api.remove('studio_order_lines', 'id=eq.' + id); await again() } };
    actions.delUp = async id => { if (confirm('¿Borrar esta nota?')) { await api.remove('studio_order_updates', 'id=eq.' + id); await again() } };
    actions.del = async () => { if (confirm(`¿Borrar el pedido #${o.number} con sus conceptos y notas? No se puede deshacer.`)) { await api.remove('studio_orders', 'id=eq.' + o.id); await go('pedidos') } };
    actions.pdf = () => {
      const c = db.clients.find(x => x.id === o.client_id), isQ = ['draft', 'quote'].includes(o.status);
      $('#print').innerHTML = h`<h1>Sintaxis Studio</h1><h2>${isQ ? 'Presupuesto' : 'Resumen de pedido'} #${o.number}</h2><p>Fecha: ${fecha(o.created_at)}<br>Cliente: ${c?.name || '—'} ${c?.email ? '· ' + c.email : ''}<br>Proyecto: ${o.title}</p>
        <table><tr><th>Concepto</th><th class="r">Cantidad</th><th class="r">Precio</th><th class="r">Importe</th></tr>${lines.map(l => h`<tr><td>${l.description}</td><td class="r">${l.quantity}</td><td class="r">${eur(l.unit_price)}</td><td class="r">${eur(l.quantity * l.unit_price)}</td></tr>`)}</table>
        <p class="r">${o.source === 'store' ? '' : h`Base imponible: ${eur(base)}<br>IVA (${o.tax_rate} %): ${eur(total - base)}<br>`}<b>Total: ${eur(total)}</b></p>
        ${ups.filter(u => u.visible_to_client && u.message.startsWith('Mantenimiento opcional')).map(u => h`<p>${u.message}</p>`)}<p><small>Documento informativo; no es una factura. Los costes de terceros (alojamiento, dominio, etc.) no están incluidos salvo que figuren como concepto. · hola@sintaxis.studio</small></p>`;
      window.print();
    };
  },

  clientes(m) {
    m.innerHTML = h`<h2>Clientes</h2><form class="card grid" id="nf"><label>Nombre<input name="name" required></label><label>Email<input name="email" type="email"></label><label>Discord<input name="discord"></label><button class="p">Añadir cliente</button></form>
      <div class="card"><div class="bar"><input id="s" placeholder="Buscar cliente"></div><div id="list"></div></div>`;
    const paint = () => { const s = $('#s').value.toLowerCase(); $('#list').innerHTML = h`<table><tr><th>Nombre</th><th>Email</th><th>Discord</th><th>Pedidos</th><th>Cuenta web</th></tr>${db.clients.filter(c => `${c.name} ${c.email} ${c.discord}`.toLowerCase().includes(s)).map(c => h`<tr data-act="open" data-id="${c.id}"><td>${c.name}</td><td>${c.email}</td><td>${c.discord}</td><td>${db.orders.filter(o => o.client_id === c.id).length}</td><td>${c.auth_user_id ? 'Vinculada' : '—'}</td></tr>`)}</table>` };
    $('#s').oninput = paint; paint();
    actions.open = id => go('cliente', id);
    onSubmit('#nf', async f => { await api.insert('studio_clients', { name: f.name, email: f.email || null, discord: f.discord || null }); await go('clientes'); toast('Cliente añadido') });
  },

  async cliente(m) {
    const c = db.clients.find(x => x.id === arg); if (!c) return go('clientes');
    const note = (await api.list('studio_client_notes', 'select=notes&client_id=eq.' + c.id))[0]?.notes || '';
    m.innerHTML = h`<div class="bar"><button data-nav="clientes">← Clientes</button><h2 class="sp" style="margin:0">${c.name}</h2><button class="d" data-act="del">Borrar</button></div>
      <form class="card" id="ef"><div class="grid"><label>Nombre<input name="name" required value="${c.name}"></label><label>Email<input name="email" type="email" value="${c.email}"></label><label>Discord<input name="discord" value="${c.discord}"></label></div><br><label>Notas internas (el cliente no las ve)<textarea name="notes" rows="4">${note}</textarea></label><br><button class="p">Guardar</button></form>
      <div class="card"><h3>Acceso a la web de seguimiento</h3><p>${c.auth_user_id ? 'Este cliente tiene una cuenta vinculada.' : 'El cliente debe crear su cuenta en la web de seguimiento y confirmar el email. Después, vincúlala aquí.'}</p>
      ${c.auth_user_id ? h`<button class="d" data-act="unlink">Desvincular cuenta</button>` : h`<form class="grid" id="kf"><label>Email de su cuenta<input name="email" type="email" required value="${c.email}"></label><button>Vincular cuenta</button></form>`}</div>
      <div class="card"><h3>Sus pedidos</h3>${ordersTable(db.orders.filter(o => o.client_id === c.id))}</div>`;
    onSubmit('#ef', async f => { await api.update('studio_clients', 'id=eq.' + c.id, { name: f.name, email: f.email || null, discord: f.discord || null }); await api.upsert('studio_client_notes', { client_id: c.id, notes: f.notes }, 'client_id'); await go('cliente', c.id); toast('Guardado') });
    onSubmit('#kf', async f => { if (!confirm(`¿Has comprobado que ${f.email} es de ${c.name}? Verá todos sus pedidos.`)) return; await api.rpc('studio_link_client', { p_client: c.id, p_email: f.email }); await go('cliente', c.id); toast('Cuenta vinculada') });
    actions.open = id => go('pedido', id);
    actions.unlink = async () => { if (confirm('¿Quitar el acceso de esta cuenta?')) { await api.update('studio_clients', 'id=eq.' + c.id, { auth_user_id: null }); await go('cliente', c.id) } };
    actions.del = async () => { if (db.orders.some(o => o.client_id === c.id)) throw new Error('No se puede borrar: el cliente tiene pedidos'); if (confirm(`¿Borrar a ${c.name}?`)) { await api.remove('studio_clients', 'id=eq.' + c.id); await go('clientes') } };
  },

  finanzas(m) {
    m.innerHTML = h`<h2>Ingresos y gastos</h2><form class="card grid" id="ff"><label>Tipo<select name="kind"><option value="expense">Gasto</option><option value="income">Ingreso</option></select></label><label>Concepto<input name="concept" required></label><label>Importe<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Fecha<input name="entry_date" type="date" value="${today()}" required></label><button class="p">Añadir</button></form>
      <div class="card"><div class="bar"><input id="mo" type="month" value="${today().slice(0, 7)}"><button data-act="all">Ver todo</button><span class="sp"></span><b id="bal"></b><button data-act="csv">Exportar CSV</button></div><div id="list"></div></div>`;
    const shown = () => db.finance.filter(f => f.entry_date.startsWith($('#mo').value));
    const paint = () => { const l = shown(), s = k => l.filter(f => f.kind === k).reduce((a, f) => a + Number(f.amount), 0);
      $('#bal').textContent = `Ingresos ${eur(s('income'))} · Gastos ${eur(s('expense'))} · Balance ${eur(s('income') - s('expense'))}`;
      $('#list').innerHTML = h`<table><tr><th>Fecha</th><th>Concepto</th><th class="r">Importe</th><th></th></tr>${l.map(f => h`<tr><td>${fecha(f.entry_date)}</td><td>${f.concept}</td><td class="r">${f.kind === 'income' ? '+' : '−'} ${eur(f.amount)}</td><td class="r"><button class="d" data-act="del" data-id="${f.id}" aria-label="Borrar">✕</button></td></tr>`)}</table>` };
    $('#mo').onchange = paint; paint();
    actions.all = () => { $('#mo').value = ''; paint() };
    actions.del = async id => { if (confirm('¿Borrar este movimiento? El estado de pago del pedido no cambia solo.')) { await api.remove('studio_finance', 'id=eq.' + id); await go('finanzas') } };
    actions.csv = () => {
      const q = v => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"' };
      const text = '﻿' + [['Fecha', 'Tipo', 'Concepto', 'Importe'], ...shown().map(f => [f.entry_date, f.kind === 'income' ? 'Ingreso' : 'Gasto', f.concept, String(f.amount).replace('.', ',')])].map(r => r.map(q).join(';')).join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = 'sintaxis-finanzas.csv'; a.click();
    };
    onSubmit('#ff', async f => { await api.insert('studio_finance', { ...f, amount: Number(f.amount) }); await go('finanzas'); toast('Añadido') });
  },

  catalogo(m) {
    const K = { service: 'Servicio', extra: 'Extra', maintenance: 'Mantenimiento', radio: 'Radio RP' };
    m.innerHTML = h`<h2>Catálogo y precios (sin IVA)</h2><p class="mut">Con la tienda actualizada, los cambios de precio y visibilidad de los productos que ya tiene se aplican al recargar la web. Los productos nuevos solo aparecen en la calculadora.</p>
      <form class="card grid" id="nf"><label>Tipo<select name="kind">${opts(K, 'extra')}</select></label><label>Nombre<input name="name" required></label><label>Precio<input name="price" type="number" min="0" step="0.01" required></label><button class="p">Añadir</button></form>
      <div class="card"><table><tr><th>Producto</th><th>Tipo</th><th>Precio €</th><th>Activo</th><th></th></tr>${db.catalog.map(c => h`<tr data-row="${c.id}"><td><input data-f="name" value="${c.name}"></td><td>${K[c.kind]}</td><td><input data-f="price" type="number" min="0" step="0.01" value="${c.price}" style="width:110px"></td><td><input data-f="active" type="checkbox" ${c.active ? h`checked` : ''}></td><td><button data-act="save" data-id="${c.id}">Guardar</button></td></tr>`)}</table></div>`;
    actions.save = async id => { const r = m.querySelector(`[data-row="${id}"]`), v = f => r.querySelector(`[data-f="${f}"]`);
      if (!v('name').value.trim() || v('price').value === '' || Number(v('price').value) < 0) throw new Error('Escribe un nombre y un precio válido');
      await api.update('studio_catalog', 'id=eq.' + id, { name: v('name').value.trim(), price: Number(v('price').value), active: v('active').checked, updated_at: new Date().toISOString() }); await go('catalogo'); toast('Precio guardado') };
    onSubmit('#nf', async f => { await api.insert('studio_catalog', { ...f, price: Number(f.price), sort_order: 1000 }); await go('catalogo'); toast('Producto añadido') });
  },

  async equipo(m) {
    const team = await api.rpc('studio_team');
    m.innerHTML = h`<h2>Equipo</h2><div class="card"><p>La persona debe crear su cuenta (botón «Crear cuenta» de esta app) y confirmar el email. Después añádela aquí.</p><form class="grid" id="tf"><label>Email<input name="email" type="email" required></label><label>Rol<select name="role"><option value="member">Equipo (sin finanzas)</option><option value="owner">Propietario (acceso total)</option></select></label><button class="p">Añadir o cambiar rol</button></form></div>
      <div class="card"><table><tr><th>Email</th><th>Rol</th><th></th></tr>${team.map(t => h`<tr><td>${t.email}</td><td>${t.role === 'owner' ? 'Propietario' : 'Equipo'}</td><td class="r">${t.email === api.session.user.email ? 'Tú' : h`<button class="d" data-act="out" data-id="${t.email}">Quitar</button>`}</td></tr>`)}</table></div>`;
    onSubmit('#tf', async f => { await api.rpc('studio_set_staff', { p_email: f.email, p_role: f.role }); await go('equipo'); toast('Equipo actualizado') });
    actions.out = async email => { if (confirm(`¿Quitar a ${email} del equipo?`)) { await api.rpc('studio_set_staff', { p_email: email, p_role: 'none' }); await go('equipo') } };
  }
};
setInterval(() => fetch('/__alive').catch(() => {}), 20000);
start();
