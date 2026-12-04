/* Cuando el cliente vuelve de Wompi, confirmamos el pago directamente con Wompi (no con lo que diga el navegador). */
const { sb, siteData } = require('../lib/sb');
const Pricing = require('../lib/pricing');
const ONLINE = ['card', 'pse', 'wallet'];

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { code, t, id } = req.query || {};
    if (!code || !t) return res.status(400).json({ error: 'Faltan datos.' });
    const rows = await sb('/rest/v1/orders?select=id,code,total,payment_status,data&code=eq.' + encodeURIComponent(code) + '&token=eq.' + encodeURIComponent(t));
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
    // Pago en línea aprobado: se entregan los bonos "para la siguiente compra" que estén vigentes
    let bonuses = [];
    if (status === 'Pagado' && ONLINE.includes(((order.data || {}).payment || {}).method)) {
      try {
        const d = await siteData(['promos']);
        bonuses = (Array.isArray(d.promos) ? d.promos : []).filter(p => p && p.when === 'after' && Pricing.isLive(p))
          .map(p => ({ title: p.title || 'Bono', code: String(p.code || '').trim().toUpperCase(), description: p.description || '' }));
      } catch (e) { console.error(e); }
    }
    res.status(200).json({ paymentStatus: status, total: order.total, bonuses });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No pudimos consultar el pago.' });
  }
};
