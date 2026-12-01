/* Cálculo del flete. DEBE dar el mismo resultado que el de la tienda (index.html, sección "Envío"). */
const SHIP_DEPTS = ['Amazonas','Antioquia','Arauca','Atlántico','Bogotá D.C.','Bolívar','Boyacá','Caldas','Caquetá','Casanare','Cauca','Cesar','Chocó','Córdoba','Cundinamarca','Guainía','Guaviare','Huila','La Guajira','Magdalena','Meta','Nariño','Norte de Santander','Putumayo','Quindío','Risaralda','San Andrés y Providencia','Santander','Sucre','Tolima','Valle del Cauca','Vaupés','Vichada'];
const SHIP_SPECIAL = ['Amazonas','Arauca','Caquetá','Casanare','Chocó','Guainía','Guaviare','Putumayo','San Andrés y Providencia','Vaupés','Vichada'];
const normTxt = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function config(settings) {
  const rates = {};
  SHIP_DEPTS.forEach(d => { rates[d] = SHIP_SPECIAL.includes(d) ? 30000 : (d === 'Antioquia' ? 10000 : 15000); });
  const s = (settings && settings.shipping) || {};
  return {
    rates: Object.assign(rates, s.rates || {}),
    defaultRate: s.defaultRate != null && s.defaultRate !== '' ? Number(s.defaultRate) : 20000,
    extraPct: s.extraPct != null && s.extraPct !== '' ? Number(s.extraPct) : 50,
    cities: String(s.cities || '')
  };
}
function cityRates(text) {
  const out = {};
  String(text || '').split('\n').forEach(line => {
    const m = line.match(/^(.+?)\s*[=:]\s*\$?\s*([\d.,]+)\s*$/); if (!m) return;
    const n = Number(m[2].replace(/[.,]/g, '')); if (isFinite(n)) out[normTxt(m[1])] = n;
  });
  return out;
}
/* products: un producto por cada par del pedido (con su campo freeShipping) */
function shipQuote(settings, dept, city, products) {
  const paid = products.filter(p => !(p && p.freeShipping)).length;
  const res = { known: false, cost: 0, paid, zone: '' };
  if (!products.length) return res;
  if (paid === 0) { res.known = true; return res; }
  if (!dept) return res;
  const cfg = config(settings), byCity = cityRates(cfg.cities), c = normTxt(city);
  let base = c && byCity[c] != null ? byCity[c] : Number(cfg.rates[dept]);
  if (!isFinite(base) || base < 0) base = cfg.defaultRate;
  const extra = isFinite(cfg.extraPct) ? cfg.extraPct : 50;
  res.known = true; res.base = base; res.zone = String(city || '').trim() || dept;
  res.cost = Math.round(base * (1 + (paid - 1) * extra / 100) / 100) * 100;
  return res;
}
module.exports = { shipQuote, normTxt };
