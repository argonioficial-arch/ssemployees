// Motor de cálculo de presupuestos SSMobile. Puro: no toca red ni pantalla.
// Cada presupuesto guarda en su configuración nombre y precio de lo elegido, así que
// cambiar las tarifas después no altera los presupuestos ya hechos.
(function (root) {
  const c = n => Math.round(Number(n || 0) * 100);          // euros -> céntimos
  const e = n => n / 100;                                    // céntimos -> euros
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

  function emptyConfig() {
    return {
      client: { id: '', name: '', server: '', users: 200, discord: '', notes: '' },
      license: { blockSize: 200, blockPrice: 9.99, blocksOverride: null, special: null },
      package: null,            // {slug,name,price,usersLimit,appsLimit,description}
      apps: [], looks: [], customs: [], integrations: [],
      discount: { mode: 'none', value: 0, promo: null, reason: '' },
      tax: { enabled: false, rate: 21 }
    };
  }

  function blocksFor(cfg) {
    const size = Math.max(1, Number(cfg.license.blockSize) || 200);
    const users = Math.max(0, Math.floor(Number(cfg.client.users) || 0));
    const auto = Math.max(1, Math.ceil(users / size));
    const o = cfg.license.blocksOverride;
    return { size, users, auto, blocks: o != null && o >= 1 ? Math.floor(o) : auto };
  }

  function calc(cfg) {
    const warnings = [], lines = [];
    const { size, blocks } = blocksFor(cfg);
    const bp = c(cfg.license.blockPrice), pkg = cfg.package;
    const add = (group, label, cents, extra = {}) => lines.push({ group, label, cents, ...extra });

    // 1-3. Licencia, bloques y paquete
    if (pkg) {
      const pkgBlocks = Math.max(1, Math.ceil((Number(pkg.usersLimit) || size) / size));
      add('license', 'Licencia SSMobile', 0, { included: true, detail: `Incluida en el paquete ${pkg.name}` });
      add('package', `Paquete ${pkg.name}`, c(pkg.price), { detail: `Hasta ${pkg.usersLimit} usuarios` });
      const extra = Math.max(0, blocks - pkgBlocks);
      if (extra) add('blocks', `Bloques adicionales de ${size} usuarios`, extra * bp, { qty: extra, unit: e(bp) });
      if (cfg.license.special != null) warnings.push('El precio especial de licencia no se aplica cuando hay un paquete.');
    } else if (cfg.license.special != null) {
      add('license', 'Licencia SSMobile (precio especial)', c(cfg.license.special), { detail: `${blocks} bloque(s) de ${size} usuarios` });
    } else {
      add('license', `Licencia SSMobile (hasta ${size} usuarios)`, bp);
      if (blocks > 1) add('blocks', `Bloques adicionales de ${size} usuarios`, (blocks - 1) * bp, { qty: blocks - 1, unit: e(bp) });
    }

    // 4. Aplicaciones: una sola vez cada una; el paquete descuenta las incluidas.
    const seen = new Set(), apps = [];
    for (const a of cfg.apps) if (!seen.has(a.slug)) { seen.add(a.slug); apps.push(a) }
    let includedSlugs = new Set();
    if (pkg && pkg.appsLimit !== 0) {
      const n = pkg.appsLimit < 0 ? apps.length : pkg.appsLimit;
      // Se incluyen las más caras: es lo más favorable para el cliente.
      [...apps].sort((a, b) => c(b.price) - c(a.price) || a.name.localeCompare(b.name)).slice(0, n).forEach(a => includedSlugs.add(a.slug));
    }
    for (const a of apps) {
      const inc = includedSlugs.has(a.slug);
      add('apps', a.name, inc ? 0 : c(a.price), { included: inc, detail: inc ? `Incluida en el paquete ${pkg.name}` : a.notes || '', original: c(a.price) });
    }

    // 5-7
    for (const l of cfg.looks) add('looks', l.name, c(l.price), { detail: l.notes || '' });
    for (const x of cfg.customs) add('customs', x.name || 'Aplicación a medida', c(x.price), { detail: [x.type, x.description, x.notes].filter(Boolean).join(' · ') });
    for (const i of cfg.integrations) add('integrations', i.name, c(i.price), { from: !!i.from, feasible: !!i.feasible, detail: i.notes || '' });

    // 8. Un único descuento posible: el modo es excluyente.
    const gross = lines.reduce((a, l) => a + l.cents, 0), d = cfg.discount;
    let disc = 0, discLabel = '';
    const val = Number(d.value) || 0;
    const percent = (p, label) => { p = clamp(p, 0, 100); if (p !== (Number(d.value) || 0) && d.mode !== 'promo') warnings.push('El porcentaje debe estar entre 0 y 100.'); disc = Math.round(gross * p / 100); discLabel = label };
    const fixed = (v, label) => { disc = Math.min(c(v), gross); discLabel = label; if (c(v) > gross) warnings.push('El descuento supera el importe: se limita al total.') };
    if (d.mode === 'percent') percent(val, `Descuento ${val} %`);
    else if (d.mode === 'fixed') fixed(val, 'Descuento en euros');
    else if (d.mode === 'manual') fixed(val, `Descuento manual${d.reason ? ': ' + d.reason : ''}`);
    else if (d.mode === 'promo' && d.promo) {
      if (d.promo.type === 'percent') { disc = Math.round(gross * clamp(d.promo.value, 0, 100) / 100); discLabel = `Promoción ${d.promo.name} (${d.promo.value} %)` }
      else fixed(d.promo.value, `Promoción ${d.promo.name}`);
    } else if (d.mode === 'special') {
      if (c(val) > gross) warnings.push('El precio especial es mayor que el precio original; no se aplica.');
      else { disc = gross - c(val); discLabel = 'Precio especial para el cliente' }
    }
    if (d.mode !== 'none' && d.mode !== 'promo' && val < 0) warnings.push('El valor del descuento no puede ser negativo.');
    if (d.mode === 'promo' && !d.promo) warnings.push('Elige una promoción.');
    disc = Math.max(0, disc);

    const subtotal = gross - disc;
    const taxCents = cfg.tax.enabled ? Math.round(subtotal * Math.max(0, Number(cfg.tax.rate) || 0) / 100) : 0;
    return {
      lines: lines.map(l => ({ ...l, amount: e(l.cents) })), blocks, warnings,
      includedApps: [...includedSlugs],
      appsExtra: pkg && pkg.appsLimit > 0 ? Math.max(0, apps.length - pkg.appsLimit) : 0,
      original: e(gross), discount: e(disc), discountLabel: discLabel,
      subtotal: e(subtotal), taxRate: cfg.tax.enabled ? Number(cfg.tax.rate) || 0 : 0, tax: e(taxCents), total: e(subtotal + taxCents)
    };
  }

  // Tarifas predeterminadas: único origen, usado para cargar y para restaurar.
  const DEFAULTS = [
    { kind: 'license', slug: 'license', name: 'Licencia SSMobile', description: 'Hasta 200 usuarios. Cada bloque adicional de 200 usuarios cuesta lo mismo.', price: 9.99, meta: { block_users: 200 } },
    { kind: 'app', slug: 'ss-bank', name: 'SS Bank', description: 'Saldo, transferencias, historial y operaciones bancarias de roleplay.', price: 4.99 },
    { kind: 'app', slug: 'ss-license', name: 'SS License', description: 'Gestión de licencias de conducir, armas, permisos y caducidades.', price: 2.99 },
    { kind: 'app', slug: 'ss-messenger', name: 'SS Messenger', description: 'Mensajes privados, grupos, contactos e historial.', price: 2.99 },
    { kind: 'app', slug: 'ss-emergency', name: 'SS Emergency', description: 'Solicitudes de emergencia, avisos y registro de incidencias.', price: 3.99 },
    { kind: 'app', slug: 'ss-home', name: 'SS Home', description: 'Viviendas, propiedades, alquileres y gestión de llaves.', price: 3.99 },
    { kind: 'app', slug: 'ss-market', name: 'SS Market', description: 'Catálogo de productos, compras, pedidos y comercios.', price: 3.99 },
    { kind: 'app', slug: 'ss-calendar', name: 'SS Calendar', description: 'Calendario, citas, recordatorios y eventos.', price: 1.99 },
    { kind: 'look', slug: 'look-nombre-icono', name: 'Cambio de nombre e icono', price: 2 },
    { kind: 'look', slug: 'look-colores', name: 'Personalización de colores y apariencia', price: 3 },
    { kind: 'look', slug: 'look-textos', name: 'Modificación de textos y denominaciones', price: 2 },
    { kind: 'look', slug: 'look-inicio', name: 'Pantalla de inicio personalizada', price: 5 },
    { kind: 'dev_type', slug: 'dev-simple', name: 'Aplicación sencilla', price: 15, price_from: true },
    { kind: 'dev_type', slug: 'dev-bd', name: 'Aplicación con base de datos', price: 30, price_from: true },
    { kind: 'dev_type', slug: 'dev-sistemas', name: 'Aplicación con varios sistemas', price: 45, price_from: true },
    { kind: 'dev_type', slug: 'dev-avanzada', name: 'Aplicación avanzada', price: 70, price_from: true },
    { kind: 'dev_example', slug: 'ex-police', name: 'SS Police', description: 'Funciones policiales.', price: 0 },
    { kind: 'dev_example', slug: 'ex-medical', name: 'SS Medical', description: 'Gestión sanitaria.', price: 0 },
    { kind: 'dev_example', slug: 'ex-government', name: 'SS Government', description: 'Administración y gobierno.', price: 0 },
    { kind: 'dev_example', slug: 'ex-news', name: 'SS News', description: 'Noticias y publicaciones.', price: 0 },
    { kind: 'dev_example', slug: 'ex-taxi', name: 'SS Taxi', description: 'Solicitudes y gestión de taxis.', price: 0 },
    { kind: 'dev_example', slug: 'ex-jobs', name: 'SS Jobs', description: 'Empleos y trabajos.', price: 0 },
    { kind: 'dev_example', slug: 'ex-garage', name: 'SS Garage', description: 'Vehículos y garajes.', price: 0 },
    { kind: 'dev_example', slug: 'ex-reports', name: 'SS Reports', description: 'Denuncias e informes.', price: 0 },
    { kind: 'integration', slug: 'int-discord', name: 'Sincronización con Discord', price: 5 },
    { kind: 'integration', slug: 'int-erlc', name: 'Sincronización con ER:LC', price: 10 },
    { kind: 'integration', slug: 'int-bd', name: 'Base de datos compartida', price: 15 },
    { kind: 'integration', slug: 'int-panel', name: 'Panel administrativo', price: 25 },
    { kind: 'integration', slug: 'int-usuarios', name: 'Sistema de gestión de usuarios', price: 10 },
    { kind: 'integration', slug: 'int-notif', name: 'Sistema de notificaciones', price: 5 },
    { kind: 'integration', slug: 'int-backup', name: 'Sistema de copias de seguridad', price: 10 },
    { kind: 'integration', slug: 'int-api', name: 'API personalizada', price: 25, price_from: true },
    { kind: 'package', slug: 'pkg-standard', name: 'STANDARD', description: 'Licencia SSMobile, hasta 200 usuarios y las aplicaciones originales incluidas en el producto.', price: 9.99, meta: { users_limit: 200, apps_limit: 0 } },
    { kind: 'package', slug: 'pkg-advanced', name: 'ADVANCED', description: 'Licencia SSMobile, hasta 200 usuarios, aplicaciones originales y hasta 3 aplicaciones adicionales del catálogo.', price: 19.99, meta: { users_limit: 200, apps_limit: 3 } },
    { kind: 'package', slug: 'pkg-ultimate', name: 'ULTIMATE', description: 'Licencia SSMobile, hasta 200 usuarios, aplicaciones originales y las 7 aplicaciones adicionales del catálogo.', price: 29.99, meta: { users_limit: 200, apps_limit: -1 } },
    { kind: 'setting', slug: 'pdf-description', name: 'Descripción de SSMobile (documento)', description: 'SSMobile es el sistema de teléfono móvil para servidores de roleplay de Sintaxis Studio. Cada licencia incluye las aplicaciones originales del producto y puede ampliarse con aplicaciones opcionales, personalizaciones visuales, integraciones y aplicaciones desarrolladas a medida.', price: 0 },
    { kind: 'setting', slug: 'pdf-terms', name: 'Condiciones comerciales (documento, una por línea)', description: 'Las tarifas indicadas son precios de partida y no precios cerrados para cualquier proyecto: el precio final depende de las características y la complejidad.\nCada bloque adicional de usuarios se cobra aparte de la licencia o del paquete.\nLas personalizaciones visuales, los desarrollos a medida y las integraciones no están incluidos en los paquetes.\nLas integraciones se ofrecen como servicios contratables, pero su funcionamiento no queda garantizado hasta comprobar su viabilidad técnica y los permisos necesarios.\nLos costes de servicios de terceros no están incluidos.\nDocumento informativo; no es una factura.', price: 0 },
    { kind: 'setting', slug: 'tax', name: 'IVA predeterminado', description: 'Valor inicial en los presupuestos nuevos. No se aplica si no se activa.', price: 0, meta: { enabled: false, rate: 21 } }
  ].map((d, i) => ({ price_from: false, description: '', active: true, availability: 'available', notes: '', meta: {}, ...d, sort_order: (i + 1) * 10, is_default: true }));

  const api = { calc, emptyConfig, blocksFor, DEFAULTS, c, e };
  if (typeof module !== 'undefined') module.exports = api; else root.SS = api;
})(typeof window !== 'undefined' ? window : globalThis);
