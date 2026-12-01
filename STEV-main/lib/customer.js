/* Cliente nuevo o recurrente, según el número de identificación (sin puntos ni espacios). */
const SOLD = ['Confirmado', 'Preparando', 'Enviado', 'En camino', 'Entregado'];   // estados que cuentan como compra concretada
const docKey = v => String(v || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
const validDoc = k => /^[0-9A-Z]{5,15}$/.test(k);

/* Cuenta compras anteriores: pagadas, o en un estado de la lista de arriba. Las canceladas no cuentan. */
async function countPrevious(sb, key, excludeId) {
  const rows = (await sb('/rest/v1/orders?select=id,payment_status,data&customer_doc=eq.' + encodeURIComponent(key) + '&limit=200')) || [];
  return rows.filter(r => (!excludeId || r.id !== excludeId) && (r.data || {}).status !== 'Cancelado' &&
    (SOLD.includes((r.data || {}).status) || r.payment_status === 'Pagado')).length;
}
module.exports = { docKey, validDoc, countPrevious, SOLD };
