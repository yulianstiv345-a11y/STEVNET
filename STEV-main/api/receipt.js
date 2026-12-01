/* Recibe el comprobante de una transferencia y lo guarda en el bucket privado "receipts". */
const { sb } = require('../lib/sb');
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const m = /^data:([a-z/]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.dataUrl || ''));
    if (!b.code || !b.token || !m || !TYPES[m[1]]) return res.status(400).json({ error: 'Archivo no válido. Sube una imagen o un PDF.' });
    const file = Buffer.from(m[2], 'base64');
    if (file.length > 4 * 1024 * 1024) return res.status(400).json({ error: 'El archivo es muy pesado. Envía una captura más liviana.' });
    const rows = await sb('/rest/v1/orders?select=id,payment_status&code=eq.' + encodeURIComponent(b.code) + '&token=eq.' + encodeURIComponent(b.token));
    const order = rows && rows[0];
    if (!order) return res.status(404).json({ error: 'No encontramos ese pedido.' });
    const path = b.code + '/' + Date.now().toString(36) + '.' + TYPES[m[1]];
    await sb('/storage/v1/object/receipts/' + path, { method: 'POST', headers: { 'Content-Type': m[1], 'x-upsert': 'true' }, body: file });
    const patch = { receipt_path: path };
    if (order.payment_status !== 'Pagado') patch.payment_status = 'Comprobante por verificar';
    await sb('/rest/v1/orders?id=eq.' + encodeURIComponent(order.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, json: patch });
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No pudimos guardar el comprobante. Inténtalo de nuevo.' });
  }
};
