/* Cuando el cliente vuelve de Wompi, confirmamos el pago directamente con Wompi (no con lo que diga el navegador). */
const { sb } = require('../lib/sb');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { code, t, id } = req.query || {};
    if (!code || !t) return res.status(400).json({ error: 'Faltan datos.' });
    const rows = await sb('/rest/v1/orders?select=id,code,total,payment_status&code=eq.' + encodeURIComponent(code) + '&token=eq.' + encodeURIComponent(t));
    const order = rows && rows[0];
    if (!order) return res.status(404).json({ error: 'Pedido no encontrado.' });
    let status = order.payment_status;

    const pub = process.env.WOMPI_PUBLIC_KEY || '';
    if (id && pub && status !== 'Pagado') {
      const api = pub.startsWith('pub_test_') ? 'https://sandbox.wompi.co/v1' : 'https://production.wompi.co/v1';
      const r = await fetch(api + '/transactions/' + encodeURIComponent(id));
      const tx = r.ok ? ((await r.json()).data || {}) : null;
      if (tx) {
        const mine = String(tx.reference || '').startsWith(order.code + '-');
        let next = null;
        if (!mine) next = 'Revisar pago';
        else if (tx.status === 'APPROVED') next = (tx.amount_in_cents === order.total * 100 && tx.currency === 'COP') ? 'Pagado' : 'Revisar pago';
        else if (['DECLINED', 'ERROR', 'VOIDED'].includes(tx.status)) next = 'Pago rechazado';
        if (next && next !== status) {
          await sb('/rest/v1/orders?id=eq.' + encodeURIComponent(order.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, json: { payment_status: next } });
          status = next;
        }
      }
    }
    res.status(200).json({ paymentStatus: status, total: order.total });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No pudimos consultar el pago.' });
  }
};
