/* Cliente nuevo o recurrente, y bonos ganados, según el número de identificación (sin puntos ni espacios). */
const SOLD = ['Confirmado', 'Preparando', 'Enviado', 'En camino', 'Entregado'];   // estados que cuentan como compra concretada
const ONLINE = ['card', 'pse', 'wallet'];                                           // pagos en línea
const docKey = v => String(v || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
const validDoc = k => /^[0-9A-Z]{5,15}$/.test(k);

/* Historial del documento: compras concretadas, pagos en línea aprobados y cuántas veces usó cada promo. */
async function history(sb, key, excludeId) {
  const all = (await sb('/rest/v1/orders?select=id,payment_status,data&customer_doc=eq.' + encodeURIComponent(key) + '&limit=200')) || [];
  const rows = all.filter(r => (!excludeId || r.id !== excludeId) && (r.data || {}).status !== 'Cancelado');
  const previous = rows.filter(r => SOLD.includes((r.data || {}).status) || r.payment_status === 'Pagado').length;
  const onlinePaid = rows.filter(r => r.payment_status === 'Pagado' && ONLINE.includes(((r.data || {}).payment || {}).method)).length;
  const used = {};
  rows.filter(r => r.payment_status !== 'Pago rechazado').forEach(r => ((r.data || {}).promoIds || []).forEach(id => { used[id] = (used[id] || 0) + 1; }));
  return { previous, onlinePaid, used };
}
/* Ids de los bonos "after" que este documento puede usar: un uso por cada compra en línea aprobada. */
function earnedIds(promos, h) {
  return (promos || []).filter(p => p && p.when === 'after' && h.onlinePaid - (h.used[p.id] || 0) > 0).map(p => p.id);
}
async function countPrevious(sb, key, excludeId) { return (await history(sb, key, excludeId)).previous; }
module.exports = { docKey, validDoc, history, earnedIds, countPrevious, SOLD, ONLINE };
