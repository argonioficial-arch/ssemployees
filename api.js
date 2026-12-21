const URL_ = 'https://czsxxznvhxkxapxlygyo.supabase.co';
const KEY = 'sb_publishable_tTVr7X63HKgMFGWKYtV_-A_H41-HlRg'; // clave pública: la seguridad la ponen las reglas RLS
let ses = null;
try { ses = JSON.parse(localStorage.getItem('sx_ses')) } catch (_) {}
const keep = s => { ses = s; try { s ? localStorage.setItem('sx_ses', JSON.stringify(s)) : localStorage.removeItem('sx_ses') } catch (_) {} };

async function req(path, { method = 'GET', body, headers = {}, token } = {}) {
  const r = await fetch(URL_ + path, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { apikey: KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers } });
  const t = await r.text();
  let d = null; try { d = t ? JSON.parse(t) : null } catch (_) { d = t }
  if (!r.ok) { const e = new Error(d?.msg || d?.message || d?.error_description || 'Error ' + r.status); e.status = r.status; throw e }
  return d;
}
const toSes = d => ({ access: d.access_token, refresh: d.refresh_token, exp: Date.now() + d.expires_in * 1000, user: d.user });
let refreshing = null;
async function token() {
  if (!ses) throw new Error('Sesión no iniciada');
  if (Date.now() > ses.exp - 60000) {
    refreshing ??= req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: ses.refresh } })
      .then(d => keep(toSes(d)))
      .catch(e => { if (e.status === 400 || e.status === 401) { keep(null); location.reload() } throw e })
      .finally(() => refreshing = null);
    await refreshing;
  }
  return ses.access;
}
const api = {
  get session() { return ses },
  async login(email, password) { keep(toSes(await req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } }))) },
  async signup(email, password) { const d = await req('/auth/v1/signup', { method: 'POST', body: { email, password } }); if (d.access_token) keep(toSes(d)) },
  async logout() { try { await req('/auth/v1/logout?scope=local', { method: 'POST', token: await token() }) } catch (_) {} keep(null) },
  // Lee todas las filas por páginas (la API limita cada respuesta).
  async list(table, query = 'select=*') {
    const all = [];
    for (let off = 0; ; off += 1000) {
      const page = await req(`/rest/v1/${table}?${query}&limit=1000&offset=${off}`, { token: await token() });
      all.push(...page); if (page.length < 1000) return all;
    }
  },
  async insert(table, row) { return req(`/rest/v1/${table}`, { method: 'POST', body: row, token: await token(), headers: { Prefer: 'return=representation' } }) },
  async upsert(table, row, on) { return req(`/rest/v1/${table}?on_conflict=${on}`, { method: 'POST', body: row, token: await token(), headers: { Prefer: 'resolution=merge-duplicates,return=representation' } }) },
  async update(table, filter, row) {
    const d = await req(`/rest/v1/${table}?${filter}`, { method: 'PATCH', body: row, token: await token(), headers: { Prefer: 'return=representation' } });
    if (!d.length) throw new Error('No se ha guardado: sin permiso o el registro ya no existe');
    return d;
  },
  async remove(table, filter) {
    const d = await req(`/rest/v1/${table}?${filter}`, { method: 'DELETE', token: await token(), headers: { Prefer: 'return=representation' } });
    if (!d.length) throw new Error('No se ha borrado: sin permiso o el registro ya no existe');
  },
  async rpc(fn, args = {}) { return req('/rest/v1/rpc/' + fn, { method: 'POST', body: args, token: await token() }) }
};
// Plantillas que escapan todo valor, salvo el HTML generado por la propia plantilla.
class Safe { constructor(s) { this.s = s } toString() { return this.s } }
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const part = v => Array.isArray(v) ? v.map(part).join('') : v instanceof Safe ? v.s : v === false ? '' : esc(v);
const h = (s, ...v) => new Safe(s.reduce((a, x, i) => a + x + (i < v.length ? part(v[i]) : ''), ''));
const eur = n => Number(n || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const fecha = d => d ? new Date(d).toLocaleDateString('es-ES') : '—';
const ESTADOS = { draft: 'Borrador', quote: 'Presupuesto', accepted: 'Aceptado', in_progress: 'En curso', review: 'En revisión', delivered: 'Entregado', cancelled: 'Cancelado' };
const PAGOS = { pending: 'Pendiente', partial: 'Parcial', paid: 'Pagado', refunded: 'Devuelto' };
const subtotal = lines => lines.reduce((a, l) => a + Math.round(l.quantity * l.unit_price * 100), 0) / 100;
const conIva = (base, rate) => Math.round(base * (100 + Number(rate))) / 100;
