/* Conexión con Supabase usando la llave de servidor (service_role). Solo se usa en /api. */
const base = () => { try { return new URL(String(process.env.SUPABASE_URL || '').trim()).origin; } catch (e) { return ''; } };
const key = () => String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

async function sb(path, opt = {}) {
  const headers = Object.assign({ apikey: key() }, opt.headers || {});
  if (key().startsWith('eyJ')) headers.Authorization = 'Bearer ' + key();
  let body = opt.body;
  if (opt.json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opt.json); }
  const r = await fetch(base() + path, { method: opt.method || 'GET', headers, body });
  const text = await r.text();
  if (!r.ok) { const e = new Error('Supabase ' + r.status + ': ' + text.slice(0, 300)); e.status = r.status; throw e; }
  return text ? JSON.parse(text) : null;
}

// Lee filas de site_data y devuelve { clave: valorYaConvertidoDeJSON }
async function siteData(keys) {
  const rows = await sb('/rest/v1/site_data?select=key,value&key=in.(' + keys.join(',') + ')');
  const out = {};
  (rows || []).forEach(r => { try { out[r.key] = JSON.parse(r.value); } catch (e) { out[r.key] = null; } });
  return out;
}

module.exports = { sb, siteData };
