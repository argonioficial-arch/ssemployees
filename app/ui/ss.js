// Módulo comercial SSMobile: configurador, historial, tarifas y documento PDF.
// Se apoya en api.js, app.js (views, actions, db, owner, onSubmit, toast, go) y ssengine.js.
(() => {
  const AV = { available: 'Disponible', development: 'En desarrollo', unavailable: 'No disponible' };
  const QS = { draft: 'Borrador', pending: 'Pendiente de enviar', sent: 'Enviado', accepted: 'Aceptado', rejected: 'Rechazado', done: 'Finalizado' };
  const GROUPS = [['license', 'Precio de licencia'], ['blocks', 'Bloques adicionales de usuarios'], ['package', 'Paquete contratado'], ['apps', 'Aplicaciones adicionales'], ['looks', 'Personalizaciones'], ['customs', 'Aplicaciones a medida'], ['integrations', 'Integraciones']];
  const SECTIONS = [['license', 'Licencia y bloques de usuarios'], ['package', 'Paquetes comerciales'], ['app', 'Aplicaciones adicionales'], ['look', 'Personalizaciones visuales'], ['dev_type', 'Desarrollos a medida: tipos y precio inicial'], ['dev_example', 'Ejemplos de aplicaciones a medida'], ['integration', 'Sistemas e integraciones'], ['promo', 'Promociones y descuentos'], ['setting', 'IVA y textos del documento']];
  const FEAS = 'Sujeta a estudio de viabilidad técnica y permisos';
  let tab = 'presupuesto', tariffs = [], cfg = null, editing = null, qstatus = 'draft', detail = null;

  const qid = n => 'SSM-' + String(n).padStart(4, '0');
  const T = kind => tariffs.filter(t => t.kind === kind).sort((a, b) => a.sort_order - b.sort_order);
  const setting = slug => tariffs.find(t => t.slug === slug);
  const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const num = v => Math.max(0, Number(v) || 0);
  const opt = (map, cur) => Object.entries(map).map(([k, v]) => h`<option value="${k}" ${k === cur ? h`selected` : ''}>${v}</option>`);
  const $m = () => document.querySelector('#main');

  async function loadTariffs() {
    tariffs = await api.list('studio_ss_tariffs', 'select=*&order=sort_order,id');
    if (!tariffs.length && owner()) {
      await api.upsert('studio_ss_tariffs', SS.DEFAULTS, 'slug');
      tariffs = await api.list('studio_ss_tariffs', 'select=*&order=sort_order,id');
    }
  }
  function newConfig() {
    const c = SS.emptyConfig(), lic = T('license')[0], tax = setting('tax');
    if (lic) { c.license.blockPrice = Number(lic.price); c.license.blockSize = Number(lic.meta.block_users) || 200 }
    if (tax) c.tax = { enabled: !!tax.meta.enabled, rate: Number(tax.meta.rate) || 21 };
    return c;
  }
  const texts = () => ({ description: setting('pdf-description')?.description || '', terms: setting('pdf-terms')?.description || '' });
  const snapApp = a => ({ slug: a.slug, name: a.name, description: a.description, price: Number(a.price), notes: '' });

  views.ssmobile = async m => {
    try { await loadTariffs() } catch (e) { m.innerHTML = h`<h2>SSMobile</h2><p class="warn">No se pueden cargar las tarifas: ${e.message}</p>`; return }
    if (!tariffs.length) { m.innerHTML = h`<h2>SSMobile</h2><div class="card">Todavía no hay tarifas cargadas. Un propietario debe abrir este apartado una vez para cargarlas.</div>`; return }
    cfg ??= newConfig();
    await render(m);
  };

  async function render(m) {
    const tabs = [['presupuesto', editing ? `Editando ${qid(editing.number)}` : 'Nuevo presupuesto'], ['historial', 'Historial'], ...(owner() ? [['tarifas', 'Tarifas']] : [])];
    m.innerHTML = h`<h2>SSMobile</h2><div class="tabs">${tabs.map(([k, v]) => h`<button data-act="sstab" data-id="${k}" class="${k === tab || (k === 'historial' && tab === 'detalle') ? 'on' : ''}">${v}</button>`)}</div><div id="ssb"></div>`;
    actions.sstab = async id => { tab = id; await render($m()) };
    try { await ({ presupuesto: pQuote, historial: pHistory, detalle: pDetail, tarifas: pTariffs }[tab])($('#ssb')) } catch (e) { toast(e.message, true) }
  }
  const reload = async () => { await loadTariffs(); await render($m()) };

  // ---------- Resumen y documento ----------
  function summaryHTML(r, c) {
    const { size } = SS.blocksFor(c);
    return h`<h3>Resumen económico</h3><p class="mut">${c.client.users} usuarios · ${r.blocks} bloque(s) de ${size}</p>
      ${GROUPS.map(([g, t]) => { const ls = r.lines.filter(l => l.group === g); return ls.length ? h`<div class="sg"><b>${t}</b>${ls.map(l => h`<div class="sl"><span>${l.qty ? h`${l.qty} × ` : ''}${l.label}${l.from ? ' (desde)' : ''} ${l.included ? h`<span class="tag">Incluida</span>` : ''}${l.feasible === false && g === 'integrations' ? h`<br><small class="mut">${FEAS}</small>` : ''}</span><span>${eur(l.amount)}</span></div>`)}</div>` : '' })}
      <div class="sl tot"><span>Precio original</span><span>${eur(r.original)}</span></div>
      ${r.discount > 0 ? h`<div class="sl"><span>${r.discountLabel}</span><span>− ${eur(r.discount)}</span></div>` : ''}
      <div class="sl"><span>Subtotal</span><span>${eur(r.subtotal)}</span></div>
      <div class="sl"><span>${c.tax.enabled ? `IVA (${r.taxRate} %)` : 'IVA'}</span><span>${c.tax.enabled ? eur(r.tax) : 'No aplicado'}</span></div>
      <div class="total">${eur(r.total)}</div>
      ${c.package && c.package.appsLimit > 0 ? h`<p class="mut">Apps incluidas en el paquete: ${Math.min(r.includedApps.length, c.package.appsLimit)} de ${c.package.appsLimit}${r.appsExtra ? `; ${r.appsExtra} más se cobran aparte` : ''}.</p>` : ''}
      ${r.warnings.map(w => h`<p class="warn">⚠ ${w}</p>`)}`;
  }

  function docHTML(c, r, number, date) {
    const tx = c.texts || texts(), cl = c.client;
    const feas = c.integrations.length > 0;
    return h`<div class="doc"><div class="hd"><img src="icon.png" alt=""><div><h1>Sintaxis Studio</h1><small>hola@sintaxis.studio</small></div>
      <div class="r"><b>Presupuesto SSMobile</b><br>Nº ${number ? qid(number) : 'sin guardar'}<br>Fecha: ${fecha(date || new Date())}</div></div>
      <h2>Cliente</h2><table class="keep"><tr><td><b>Cliente</b></td><td>${cl.name}</td><td><b>Servidor</b></td><td>${cl.server || '—'}</td></tr><tr><td><b>Usuarios</b></td><td>${cl.users}</td><td><b>Discord</b></td><td>${cl.discord || '—'}</td></tr></table>
      ${cl.notes ? h`<p class="small">Observaciones: ${cl.notes}</p>` : ''}
      <h2>SSMobile</h2><p>${tx.description}</p>
      <h2>Servicios seleccionados y desglose</h2>
      <table><tr><th>Concepto</th><th class="r">Importe</th></tr>${GROUPS.map(([g, t]) => { const ls = r.lines.filter(l => l.group === g); return ls.length ? [h`<tr><td colspan="2"><b>${t}</b></td></tr>`, ls.map(l => h`<tr><td>${l.qty ? `${l.qty} × ` : ''}${l.label}${l.from ? ' (desde)' : ''}${l.included ? ' · incluida' : ''}${l.detail ? h`<br><span class="small">${l.detail}</span>` : ''}${g === 'integrations' ? h`<br><span class="small">${l.feasible ? 'Viabilidad técnica comprobada' : FEAS}</span>` : ''}</td><td class="r">${eur(l.amount)}</td></tr>`)] : '' })}</table>
      <table class="tt keep"><tr><td class="r">Precio original</td><td class="r" style="width:110px">${eur(r.original)}</td></tr>
      ${r.discount > 0 ? h`<tr><td class="r">${r.discountLabel}</td><td class="r">− ${eur(r.discount)}</td></tr>` : ''}
      <tr><td class="r">Subtotal</td><td class="r">${eur(r.subtotal)}</td></tr>
      <tr><td class="r">${c.tax.enabled ? `IVA (${r.taxRate} %)` : 'IVA'}</td><td class="r">${c.tax.enabled ? eur(r.tax) : 'No aplicado'}</td></tr>
      <tr class="g"><td class="r">Total</td><td class="r">${eur(r.total)}</td></tr></table>
      <div class="keep"><h2>Condiciones comerciales</h2><ul>${tx.terms.split('\n').filter(x => x.trim()).map(x => h`<li>${x}</li>`)}</ul>${feas ? '' : ''}</div></div>`;
  }
  const printDoc = (c, r, n, d) => { $('#print').innerHTML = docHTML(c, r, n, d); window.print() };

  // ---------- Configurador ----------
  function pQuote(b) {
    const snapshot = () => SS.calc(cfg);
    const paintSummary = () => {
      const r = snapshot(), el = $('#sum'); if (el) el.innerHTML = summaryHTML(r, cfg);
      const bar = $('#sbt'); if (bar) bar.textContent = eur(r.total);
    };
    const paintAll = () => {
      const y = scrollY, r = snapshot(), c = cfg, d = c.discount, pkg = c.package, forced = pkg && pkg.appsLimit < 0;
      const incl = new Set(r.includedApps);
      const appCard = a => {
        const sel = c.apps.find(x => x.slug === a.slug), blocked = !a.active || a.availability === 'unavailable';
        return h`<div class="appc ${sel ? 'sel' : ''} ${blocked ? 'off' : ''}"><label class="chk"><input type="checkbox" data-toggle="apps:${a.slug}" ${sel ? h`checked` : ''} ${blocked || forced ? h`disabled` : ''}><b>${a.name}</b><span class="tag">${AV[a.availability]}</span></label>
          <p class="mut">${a.description}</p>
          ${sel ? h`<div class="grid"><label>Precio en este presupuesto (€)<input type="number" min="0" step="0.01" data-item="apps:${a.slug}:price" value="${sel.price}" ${incl.has(a.slug) ? h`disabled` : ''}></label><label>Observaciones<input data-item="apps:${a.slug}:notes" value="${sel.notes}"></label></div>${incl.has(a.slug) ? h`<span class="tag">Incluida en el paquete</span>` : ''}` : h`<b>${eur(a.price)}</b>`}
          ${!a.active ? h`<small class="mut"> Contratación desactivada</small>` : ''}</div>`;
      };
      const row = (g, t) => { const sel = c[g].find(x => x.slug === t.slug); return h`<div class="row3"><label class="chk"><input type="checkbox" data-toggle="${g}:${t.slug}" ${sel ? h`checked` : ''} ${!t.active ? h`disabled` : ''}><span>${t.name}${t.price_from ? ' (desde)' : ''}${!t.active ? ' · desactivada' : ''}${t.description ? h`<br><small class="mut">${t.description}</small>` : ''}</span></label>
        ${sel ? h`<label>€<input type="number" min="0" step="0.01" data-item="${g}:${t.slug}:price" value="${sel.price}"></label><label>Observaciones<input data-item="${g}:${t.slug}:notes" value="${sel.notes}"></label>` : h`<b>${eur(t.price)}</b><span></span>`}
        ${sel && g === 'integrations' ? h`<label class="chk" style="grid-column:1/-1"><input type="checkbox" data-item="integrations:${t.slug}:feasible" ${sel.feasible ? h`checked` : ''}>Viabilidad técnica y permisos comprobados</label>` : ''}</div>` };
      const clientSel = h`<option value="">— Cliente nuevo o sin ficha —</option>${db.clients.map(x => h`<option value="${x.id}" ${x.id === c.client.id ? h`selected` : ''}>${x.name}</option>`)}`;
      b.innerHTML = h`<div class="ssl"><div>
        <div class="card"><h3>Cliente y proyecto</h3><div class="grid"><label>Cliente con ficha<select id="cli">${clientSel}</select></label><label>Nombre del cliente<input data-bind="client.name" value="${c.client.name}"></label><label>Nombre del servidor<input data-bind="client.server" value="${c.client.server}"></label><label>Número de usuarios<input type="number" min="1" step="1" data-num="req" data-bind="client.users" value="${c.client.users}"></label><label>Discord del cliente<input data-bind="client.discord" value="${c.client.discord}"></label></div><br><label>Observaciones del proyecto<textarea rows="2" data-bind="client.notes">${c.client.notes}</textarea></label></div>
        <div class="card"><h3>Licencia</h3><p class="mut">Los bloques se calculan solos según los usuarios; puedes forzarlos o fijar un precio.</p><div class="grid">
          <label>Usuarios por bloque<input type="number" min="1" step="1" data-num="req" data-bind="license.blockSize" value="${c.license.blockSize}"></label>
          <label>Precio por bloque (€)<input type="number" min="0" step="0.01" data-num="req" data-bind="license.blockPrice" value="${c.license.blockPrice}"></label>
          <label>Bloques (vacío = automático: ${SS.blocksFor(c).auto})<input type="number" min="1" step="1" data-num="opt" data-bind="license.blocksOverride" value="${c.license.blocksOverride ?? ''}"></label>
          <label>Precio especial de licencia (€)<input type="number" min="0" step="0.01" data-num="opt" data-bind="license.special" value="${c.license.special ?? ''}" ${pkg ? h`disabled` : ''}></label></div>
          ${pkg ? h`<p class="mut">Con un paquete, el precio especial de licencia no se aplica.</p>` : ''}</div>
        <div class="card"><h3>Paquete</h3><div class="pk"><label><input type="radio" name="pkg" data-pkg="" ${!pkg ? h`checked` : ''}> <b>Sin paquete</b><span class="mut">Licencia y aplicaciones por separado</span></label>
          ${T('package').filter(p => p.active || pkg?.slug === p.slug).map(p => h`<label><input type="radio" name="pkg" data-pkg="${p.slug}" ${pkg?.slug === p.slug ? h`checked` : ''}> <b>${p.name}</b><span class="price">${eur(p.price)}</span><span class="mut">${p.description}</span></label>`)}</div>
          <p class="mut">Las aplicaciones incluidas en el paquete no se suman; los bloques extra, personalizaciones, desarrollos e integraciones se cobran aparte.</p></div>
        <div class="card"><h3>Aplicaciones adicionales</h3><div class="apps">${T('app').map(appCard)}</div></div>
        <div class="card"><h3>Personalizaciones visuales</h3>${T('look').map(t => row('looks', t))}</div>
        <div class="card"><h3>Aplicaciones a medida</h3><p class="mut">Precios iniciales orientativos: ajusta el precio de cada desarrollo.</p>
          <table>${T('dev_type').map(t => h`<tr><td>${t.name}</td><td class="r">${t.price_from ? 'Desde ' : ''}${eur(t.price)}</td></tr>`)}</table>
          <div class="chips">${T('dev_example').map(x => h`<button type="button" data-act="ex" data-id="${x.slug}">${x.name}</button>`)}</div>
          <form id="cuf" class="grid"><label>Nombre<input name="name" required></label><label>Tipo<select id="cut" name="type">${T('dev_type').map(t => h`<option value="${t.name}" data-p="${t.price}">${t.name}</option>`)}</select></label><label>Precio (€)<input name="price" type="number" min="0" step="0.01" value="${T('dev_type')[0]?.price ?? 0}" required></label><label>Descripción<input name="description"></label><label>Observaciones<input name="notes"></label><button>Añadir aplicación</button></form>
          ${c.customs.map(x => h`<div class="row3"><span><b>${x.name}</b><br><small class="mut">${x.type}${x.description ? ' · ' + x.description : ''}</small></span><label>€<input type="number" min="0" step="0.01" data-item="customs:${x.id}:price" value="${x.price}"></label><button type="button" class="d" data-act="rmcustom" data-id="${x.id}">Quitar</button></div>`)}</div>
        <div class="card"><h3>Sistemas e integraciones</h3><div class="note">Las integraciones son servicios contratables, pero no se garantiza su funcionamiento hasta comprobar su viabilidad técnica y los permisos necesarios.</div>${T('integration').map(t => row('integrations', t))}</div>
        <div class="card"><h3>Descuento</h3><p class="mut">Solo puede aplicarse un descuento a la vez; así no se duplican por error.</p><div class="grid">
          <label>Tipo<select data-bind="discount.mode">${opt({ none: 'Sin descuento', percent: 'Porcentaje', fixed: 'Cantidad fija (€)', promo: 'Promoción', special: 'Precio especial para el cliente', manual: 'Descuento manual' }, d.mode)}</select></label>
          ${['percent', 'fixed', 'manual'].includes(d.mode) ? h`<label>${d.mode === 'percent' ? 'Porcentaje' : 'Importe (€)'}<input type="number" min="0" step="0.01" data-num="req" data-bind="discount.value" value="${d.value}"></label>` : ''}
          ${d.mode === 'special' ? h`<label>Precio final acordado, sin IVA (€)<input type="number" min="0" step="0.01" data-num="req" data-bind="discount.value" value="${d.value}"></label>` : ''}
          ${d.mode === 'manual' ? h`<label>Motivo<input data-bind="discount.reason" value="${d.reason}"></label>` : ''}
          ${d.mode === 'promo' ? h`<label>Promoción<select id="promo"><option value="">— Elige —</option>${T('promo').filter(p => p.active).map(p => h`<option value="${p.slug}" ${d.promo?.slug === p.slug ? h`selected` : ''}>${p.name} (${p.meta.type === 'percent' ? p.meta.value + ' %' : eur(p.meta.value)})</option>`)}</select></label>` : ''}</div></div>
        <div class="card"><h3>IVA</h3><div class="grid"><label class="chk"><input type="checkbox" data-bind="tax.enabled" ${c.tax.enabled ? h`checked` : ''}>Aplicar IVA</label><label>Porcentaje<input type="number" min="0" step="0.01" data-num="req" data-bind="tax.rate" value="${c.tax.rate}" ${!c.tax.enabled ? h`disabled` : ''}></label></div></div>
      </div><div class="sticky"><div class="card" id="sumpanel"><div id="sum"></div><hr>
        <label>Estado<select id="qst">${opt(QS, qstatus)}</select></label><br>
        <button class="p" data-act="savequote">${editing ? 'Guardar cambios' : 'Guardar presupuesto'}</button>
        ${editing ? h` <button data-act="saveas">Guardar como nuevo</button>` : ''} <button data-act="qpdf">Vista PDF</button> <button data-act="qnew">Nuevo</button></div></div></div>
        <div class="sumbar"><span>Total <b id="sbt"></b></span><button class="p" data-act="gosum">Ver resumen</button></div>`;
      scrollTo(0, y); paintSummary();
    };
    // Cambios de texto/número: solo se recalcula el resumen (no se pierde el foco).
    const setPath = (path, v) => { const k = path.split('.'); const last = k.pop(); const o = k.reduce((a, x) => a[x], cfg); o[last] = v };
    const item = t => { const [g, key, f] = t.dataset.item.split(':'); const it = cfg[g].find(x => (x.slug || x.id) === key); if (!it) return; it[f] = f === 'price' ? num(t.value) : f === 'feasible' ? t.checked : t.value };
    b.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.item) { item(t); paintSummary() }
      else if (t.dataset.bind && t.type !== 'checkbox' && t.tagName !== 'SELECT') {
        const n = t.dataset.num; setPath(t.dataset.bind, n === 'opt' ? (t.value === '' ? null : num(t.value)) : n === 'req' ? Number(t.value) || 0 : t.value); paintSummary();
      }
    });
    b.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.toggle) {
        const [g, slug] = t.dataset.toggle.split(':'), list = cfg[g], i = list.findIndex(x => x.slug === slug);
        if (i >= 0) list.splice(i, 1);
        else { const src = tariffs.find(x => x.slug === slug); list.push(g === 'apps' ? snapApp(src) : { slug, name: src.name, price: Number(src.price), from: src.price_from, notes: '', feasible: false }) }
        paintAll();
      } else if (t.dataset.pkg !== undefined) {
        const prev = cfg.package, p = T('package').find(x => x.slug === t.dataset.pkg);
        cfg.package = p ? { slug: p.slug, name: p.name, price: Number(p.price), usersLimit: Number(p.meta.users_limit) || cfg.license.blockSize, appsLimit: Number(p.meta.apps_limit ?? 0), description: p.description } : null;
        if (prev && prev.appsLimit < 0 && !(cfg.package && cfg.package.appsLimit < 0)) cfg.apps = [];
        if (cfg.package && cfg.package.appsLimit < 0) cfg.apps = T('app').filter(a => a.active && a.availability !== 'unavailable').map(snapApp);
        paintAll();
      } else if (t.id === 'cli') {
        const x = db.clients.find(k => k.id === t.value); cfg.client.id = t.value;
        if (x) { cfg.client.name = x.name; cfg.client.discord = x.discord || cfg.client.discord }
        paintAll();
      } else if (t.id === 'promo') {
        const p = T('promo').find(x => x.slug === t.value);
        cfg.discount.promo = p ? { slug: p.slug, name: p.name, type: p.meta.type, value: Number(p.meta.value) } : null; paintSummary();
      } else if (t.id === 'cut') {
        b.querySelector('#cuf [name=price]').value = t.selectedOptions[0].dataset.p;
      } else if (t.id === 'qst') qstatus = t.value;
      else if (t.dataset.bind && (t.type === 'checkbox' || t.tagName === 'SELECT')) {
        if (t.dataset.bind === 'discount.mode') cfg.discount = { mode: t.value, value: 0, promo: null, reason: '' };
        else setPath(t.dataset.bind, t.type === 'checkbox' ? t.checked : t.value);
        paintAll();
      }
    });
    paintAll();
    b.addEventListener('submit', e => {
      if (e.target.id !== 'cuf') return;
      e.preventDefault(); const f = form(e.target);
      if (!f.name.trim()) return toast('Escribe el nombre de la aplicación', true);
      cfg.customs.push({ id: uid(), name: f.name.trim(), type: f.type, description: f.description, price: num(f.price), notes: f.notes }); paintAll();
    });
    actions.ex = id => { const x = tariffs.find(t => t.slug === id); const f = $('#cuf'); f.name.value = x.name; f.description.value = x.description; f.name.focus() };
    actions.rmcustom = id => { cfg.customs = cfg.customs.filter(x => x.id !== id); paintAll() };
    actions.gosum = () => $('#sumpanel').scrollIntoView({ behavior: 'smooth' });
    actions.qpdf = () => printDoc({ ...cfg, texts: texts() }, snapshot(), editing?.number, new Date());
    actions.qnew = () => { if (confirm('¿Empezar un presupuesto nuevo? Se perderán los cambios sin guardar.')) { cfg = newConfig(); editing = null; qstatus = 'draft'; paintAll(); render($m()) } };
    const save = async asNew => {
      if (!cfg.client.name.trim()) throw new Error('Escribe el nombre del cliente');
      if (!(cfg.client.users >= 1)) throw new Error('Indica el número de usuarios (mínimo 1)');
      const r = snapshot();
      if (r.warnings.length && !confirm('Hay avisos en el cálculo:\n\n' + r.warnings.join('\n') + '\n\n¿Guardar igualmente?')) return;
      cfg.texts = texts();
      const row = { client_id: cfg.client.id || null, client_name: cfg.client.name.trim(), status: qstatus, config: cfg, breakdown: r, original: r.original, discount: r.discount, subtotal: r.subtotal, tax: r.tax, total: r.total, updated_at: new Date().toISOString() };
      if (editing && !asNew) await api.update('studio_ss_quotes', 'id=eq.' + editing.id, row);
      else { const [q] = await api.insert('studio_ss_quotes', row); editing = { id: q.id, number: q.number } }
      toast(`Presupuesto ${qid(editing.number)} guardado`); await render($m());
    };
    actions.savequote = () => save(false);
    actions.saveas = () => save(true);
  }

  // ---------- Historial ----------
  async function pHistory(b) {
    const quotes = await api.list('studio_ss_quotes', 'select=id,number,client_name,status,total,created_at,config&order=number.desc');
    b.innerHTML = h`<div class="card"><div class="bar"><input id="s" placeholder="Buscar por cliente, servidor o nº"><select id="st"><option value="">Todos los estados</option>${opt(QS)}</select></div><div id="list"></div></div>`;
    const paint = () => {
      const s = $('#s').value.toLowerCase(), st = $('#st').value;
      const l = quotes.filter(q => (!st || q.status === st) && `${qid(q.number)} ${q.client_name} ${q.config?.client?.server || ''}`.toLowerCase().includes(s));
      $('#list').innerHTML = l.length ? h`<table><tr><th>Nº</th><th>Fecha</th><th>Cliente</th><th>Servidor</th><th>Estado</th><th class="r">Total</th><th></th></tr>${l.map(q => h`<tr><td>${qid(q.number)}</td><td>${fecha(q.created_at)}</td><td>${q.client_name}</td><td>${q.config?.client?.server || ''}</td>
        <td><select data-qs="${q.id}">${opt(QS, q.status)}</select></td><td class="r">${eur(q.total)}</td>
        <td class="r"><button data-act="qview" data-id="${q.id}">Ver</button> <button data-act="qedit" data-id="${q.id}">Editar</button> <button data-act="qdup" data-id="${q.id}">Duplicar</button> <button data-act="qprint" data-id="${q.id}">PDF</button> <button class="d" data-act="qdel" data-id="${q.id}">Eliminar</button></td></tr>`)}</table>` : h`<p class="mut">No hay presupuestos.</p>`;
    };
    $('#s').oninput = paint; $('#st').onchange = paint; paint();
    b.onchange = async e => { const t = e.target; if (!t.dataset.qs) return; try { await api.update('studio_ss_quotes', 'id=eq.' + t.dataset.qs, { status: t.value, updated_at: new Date().toISOString() }); quotes.find(q => q.id === t.dataset.qs).status = t.value; toast('Estado actualizado') } catch (err) { toast(err.message, true); await render($m()) } };
    const full = async id => { const [q] = await api.list('studio_ss_quotes', 'select=*&id=eq.' + id); if (!q) throw new Error('El presupuesto ya no existe'); return q };
    actions.qview = async id => { detail = await full(id); tab = 'detalle'; await render($m()) };
    actions.qedit = async id => { const q = await full(id); cfg = Object.assign(SS.emptyConfig(), q.config); editing = { id: q.id, number: q.number }; qstatus = q.status; tab = 'presupuesto'; await render($m()) };
    actions.qdup = async id => {
      const q = await full(id), { id: _i, number: _n, created_at: _c, ...rest } = q;
      const [n] = await api.insert('studio_ss_quotes', { ...rest, status: 'draft', updated_at: new Date().toISOString() });
      toast(`Duplicado como ${qid(n.number)}`); await render($m());
    };
    actions.qprint = async id => { const q = await full(id); printDoc(q.config, q.breakdown, q.number, q.created_at) };
    actions.qdel = async id => { const q = quotes.find(x => x.id === id); if (confirm(`¿Eliminar el presupuesto ${qid(q.number)}? No se puede deshacer.`)) { await api.remove('studio_ss_quotes', 'id=eq.' + id); if (editing?.id === id) editing = null; await render($m()) } };
  }
  function pDetail(b) {
    const q = detail, c = q.config;
    b.innerHTML = h`<div class="bar"><button data-act="sstab" data-id="historial">← Historial</button><h3 class="sp" style="margin:0">${qid(q.number)} · ${q.client_name}</h3><button data-act="dedit">Editar</button><button data-act="dpdf">PDF</button></div>
      <div class="two"><div class="card"><h3>Cliente</h3><p>${c.client.name}<br>Servidor: ${c.client.server || '—'}<br>Usuarios: ${c.client.users}<br>Discord: ${c.client.discord || '—'}</p><p class="mut">${c.client.notes}</p><p>Creado: ${fecha(q.created_at)}<br>Estado: <span class="tag">${QS[q.status]}</span></p></div><div class="card">${summaryHTML(q.breakdown, c)}</div></div>`;
    actions.dedit = () => { cfg = Object.assign(SS.emptyConfig(), q.config); editing = { id: q.id, number: q.number }; qstatus = q.status; tab = 'presupuesto'; render($m()) };
    actions.dpdf = () => printDoc(q.config, q.breakdown, q.number, q.created_at);
  }

  // ---------- Tarifas (propietarios) ----------
  const slugify = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  function tRow(t) {
    const m = t.meta || {}, f = (label, inner) => h`<label>${label}${inner}</label>`, chk = (key, label, on) => h`<label class="chk"><input type="checkbox" data-f="${key}" ${on ? h`checked` : ''}>${label}</label>`;
    const isDoc = t.kind === 'setting' && t.slug !== 'tax', isTax = t.slug === 'tax';
    const appsMode = (m.apps_limit ?? 0) < 0 ? 'all' : (m.apps_limit ?? 0) === 0 ? 'none' : 'n';
    return h`<div class="card trow" data-row="${t.id}"><div class="grid">
      ${isDoc ? h`<b>${t.name}</b>` : isTax ? '' : f('Nombre', h`<input data-f="name" value="${t.name}">`)}
      ${!['setting'].includes(t.kind) || isDoc ? f(isDoc ? 'Texto' : 'Descripción', h`<textarea data-f="description" rows="${isDoc ? 6 : 2}">${t.description}</textarea>`) : ''}
      ${!['dev_example', 'promo', 'setting'].includes(t.kind) ? f(t.kind === 'license' ? 'Precio por bloque (€)' : 'Precio (€)', h`<input data-f="price" type="number" min="0" step="0.01" value="${t.price}">`) : ''}
      ${['dev_type', 'integration'].includes(t.kind) ? chk('price_from', 'Precio «desde»', t.price_from) : ''}
      ${!['license', 'setting', 'dev_example'].includes(t.kind) ? chk('active', t.kind === 'promo' ? 'Activa' : 'Contratable', t.active) : ''}
      ${t.kind === 'app' ? f('Disponibilidad', h`<select data-f="availability">${opt(AV, t.availability)}</select>`) : ''}
      ${['app', 'integration'].includes(t.kind) ? f('Observaciones', h`<input data-f="notes" value="${t.notes}">`) : ''}
      ${t.kind === 'license' ? f('Usuarios por bloque', h`<input data-f="block_users" type="number" min="1" step="1" value="${m.block_users || 200}">`) : ''}
      ${t.kind === 'package' ? [f('Límite de usuarios', h`<input data-f="users_limit" type="number" min="1" step="1" value="${m.users_limit || 200}">`), f('Apps adicionales incluidas', h`<select data-f="apps_mode">${opt({ none: 'Ninguna', n: 'Hasta un número', all: 'Todas' }, appsMode)}</select>`), f('Número (si «hasta»)', h`<input data-f="apps_n" type="number" min="1" step="1" value="${appsMode === 'n' ? m.apps_limit : 3}">`)] : ''}
      ${t.kind === 'promo' ? [f('Tipo', h`<select data-f="ptype">${opt({ percent: 'Porcentaje', fixed: 'Euros' }, m.type)}</select>`), f('Valor', h`<input data-f="pvalue" type="number" min="0" step="0.01" value="${m.value ?? 0}">`)] : ''}
      ${isTax ? [chk('tax_on', 'Aplicar IVA por defecto en presupuestos nuevos', m.enabled), f('IVA por defecto (%)', h`<input data-f="tax_rate" type="number" min="0" step="0.01" value="${m.rate ?? 21}">`)] : ''}
      </div><br><button class="p" data-act="tsave" data-id="${t.id}">Guardar</button>${t.kind !== 'setting' && t.kind !== 'license' ? h` <button class="d" data-act="tdel" data-id="${t.id}">Eliminar</button>` : ''}</div>`;
  }
  function pTariffs(b) {
    b.innerHTML = h`<div class="bar"><p class="mut sp">Los cambios se guardan en la base de datos y no alteran los presupuestos ya guardados.</p><button class="d" data-act="restore">Restaurar tarifas predeterminadas</button></div>
      ${SECTIONS.map(([k, title]) => h`<details class="card" ${k === 'license' || k === 'package' ? h`open` : ''}><summary><b>${title}</b> <span class="mut">(${T(k).length})</span></summary><br>${T(k).map(tRow)}
        ${!['license', 'setting'].includes(k) ? h`<form class="card grid tadd" data-kind="${k}"><label>Nombre<input name="name" required></label><label>Descripción<input name="description"></label>
          ${!['dev_example', 'promo'].includes(k) ? h`<label>Precio (€)<input name="price" type="number" min="0" step="0.01" value="0" required></label>` : ''}
          ${k === 'promo' ? h`<label>Tipo<select name="ptype"><option value="percent">Porcentaje</option><option value="fixed">Euros</option></select></label><label>Valor<input name="pvalue" type="number" min="0" step="0.01" required></label>` : ''}
          <button>Añadir</button></form>` : ''}</details>`)}`;
    const read = (row, t) => {
      const v = f => row.querySelector(`[data-f="${f}"]`), has = f => !!v(f), patch = { updated_at: new Date().toISOString() }, meta = { ...(t.meta || {}) };
      if (has('name')) { patch.name = v('name').value.trim(); if (!patch.name) throw new Error('El nombre no puede estar vacío') }
      if (has('description')) patch.description = v('description').value;
      if (has('price')) { const p = Number(v('price').value); if (!(p >= 0) || v('price').value === '') throw new Error('Precio no válido'); patch.price = p }
      if (has('price_from')) patch.price_from = v('price_from').checked;
      if (has('active')) patch.active = v('active').checked;
      if (has('availability')) patch.availability = v('availability').value;
      if (has('notes')) patch.notes = v('notes').value;
      if (has('block_users')) { meta.block_users = Math.floor(Number(v('block_users').value)); if (!(meta.block_users >= 1)) throw new Error('Los usuarios por bloque deben ser 1 o más') }
      if (has('users_limit')) {
        meta.users_limit = Math.floor(Number(v('users_limit').value)); if (!(meta.users_limit >= 1)) throw new Error('El límite de usuarios debe ser 1 o más');
        const mode = v('apps_mode').value, n = Math.floor(Number(v('apps_n').value));
        if (mode === 'n' && !(n >= 1)) throw new Error('Indica cuántas aplicaciones incluye'); meta.apps_limit = mode === 'all' ? -1 : mode === 'none' ? 0 : n;
      }
      if (has('ptype')) { meta.type = v('ptype').value; meta.value = Number(v('pvalue').value); if (!(meta.value >= 0) || (meta.type === 'percent' && meta.value > 100)) throw new Error('Valor de promoción no válido') }
      if (has('tax_on')) { meta.enabled = v('tax_on').checked; meta.rate = Number(v('tax_rate').value); if (!(meta.rate >= 0)) throw new Error('IVA no válido') }
      patch.meta = meta; return patch;
    };
    actions.tsave = async id => { const row = b.querySelector(`[data-row="${id}"]`); await api.update('studio_ss_tariffs', 'id=eq.' + id, read(row, tariffs.find(t => t.id === id))); await reload(); toast('Tarifa guardada') };
    actions.tdel = async id => { const t = tariffs.find(x => x.id === id); if (confirm(`¿Eliminar «${t.name}» del catálogo? Los presupuestos guardados no cambian.`)) { await api.remove('studio_ss_tariffs', 'id=eq.' + id); await reload() } };
    actions.restore = async () => {
      if (!confirm('Se restablecerán los precios, textos y límites de las tarifas predeterminadas (y se recrearán las que hayas borrado). Tus tarifas propias se conservan y los presupuestos guardados no cambian. ¿Continuar?')) return;
      const now = new Date().toISOString(); await api.upsert('studio_ss_tariffs', SS.DEFAULTS.map(d => ({ ...d, updated_at: now })), 'slug'); await reload(); toast('Tarifas restauradas');
    };
    b.querySelectorAll('.tadd').forEach(fm => fm.onsubmit = async e => {
      e.preventDefault(); const kind = fm.dataset.kind, d = form(fm), btn = e.submitter; btn.disabled = true;
      try {
        const meta = kind === 'package' ? { users_limit: 200, apps_limit: 0 } : kind === 'promo' ? { type: d.ptype, value: Number(d.pvalue) } : {};
        if (kind === 'promo' && meta.type === 'percent' && meta.value > 100) throw new Error('El porcentaje no puede superar 100');
        const max = Math.max(0, ...tariffs.map(t => t.sort_order));
        await api.insert('studio_ss_tariffs', { kind, slug: `${kind}-${slugify(d.name) || 'nuevo'}-${Math.random().toString(36).slice(2, 6)}`, name: d.name.trim(), description: d.description || '', price: kind === 'promo' || kind === 'dev_example' ? 0 : num(d.price), meta, sort_order: max + 10 });
        await reload(); toast('Añadido');
      } catch (err) { toast(err.message, true); btn.disabled = false }
    });
  }
})();
