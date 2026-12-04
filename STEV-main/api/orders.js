/* Crea un pedido. Recalcula TODO en el servidor (precios, promociones, envío, existencias):
   nunca se confía en el total que manda el navegador, solo se compara con él. */
const crypto = require('crypto');
const { sb, siteData } = require('../lib/sb');
const Pricing = require('../lib/pricing');
const { shipQuote, normTxt } = require('../lib/shipping');
const { docKey: makeDocKey, validDoc, history, earnedIds } = require('../lib/customer');

const METHODS = ['card', 'pse', 'wallet', 'transfer', 'addi', 'cod', 'wa'];
const ONLINE = ['card', 'pse', 'wallet'];
const NAMES = { card: 'Tarjeta (Wompi)', pse: 'PSE (Wompi)', wallet: 'Nequi / Bancolombia (Wompi)', addi: 'Addi', transfer: 'Transferencia bancaria', cod: 'Contra entrega', wa: 'Por acordar' };
const clean = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const hasStock = (v, size) => v && v.stock && Object.prototype.hasOwnProperty.call(v.stock, String(size)) && v.stock[String(size)] !== '' && v.stock[String(size)] !== null && isFinite(Number(v.stock[String(size)]));
const variantsOf = p => (Array.isArray(p.variants) && p.variants.length ? p.variants : [{ id: 'v0', name: '', price: p.price, sizes: p.sizes || [] }]);
class Refuse extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function methodEnabled(pay, m) {
  pay = pay || {};
  if (m === 'wa') return true;
  if (m === 'addi') return !!(pay.addi && pay.addi.enabled);
  if (m === 'transfer') return !pay.transfer || pay.transfer.enabled !== false;
  if (m === 'cod') return !pay.cod || pay.cod.enabled !== false;
  return !pay.online || (pay.online.enabled !== false && pay.online[m] !== false);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const c = b.customer || {}, method = String(b.method || '');
    if (!METHODS.includes(method)) throw new Refuse(400, 'Método de pago no válido.');
    if (b.consent !== true) throw new Refuse(400, 'Debes autorizar el tratamiento de tus datos.');
    const need = ['firstname', 'lastname', 'doctype', 'docnumber', 'email', 'phone', 'department', 'city', 'address'];
    if (need.some(k => !clean(c[k]))) throw new Refuse(400, 'Faltan datos de contacto o de envío.');
    const docKey = makeDocKey(c.docnumber);
    if (!validDoc(docKey)) throw new Refuse(400, 'Revisa tu número de documento.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(c.email))) throw new Refuse(400, 'El correo no es válido.');
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 30) throw new Refuse(400, 'El carrito está vacío.');

    const d = await siteData(['products', 'promos', 'payments', 'policies', 'settings']);
    const products = JSON.parse(JSON.stringify(Array.isArray(d.products) ? d.products : []));
    const promos = Array.isArray(d.promos) ? d.promos : [];
    if (!methodEnabled(d.payments, method)) throw new Refuse(400, 'Ese método de pago no está disponible.');

    // Política vigente
    const versions = d.policies && Array.isArray(d.policies.versions) ? d.policies.versions : [];
    const cur = versions[versions.length - 1], needsPolicy = !!(cur && cur.items && cur.items.length);
    if (needsPolicy && Number(b.policyVersion) !== Number(cur.version)) throw new Refuse(409, 'Las políticas cambiaron. Vuelve a aceptarlas.');

    // Pedido anterior que el cliente reemplaza ("Cambiar método de pago"): se borra y se devuelven las existencias
    let old = null;
    if (b.replaces && b.replaces.code && b.replaces.token) {
      const rows = await sb('/rest/v1/orders?select=id,payment_status,receipt_path,data&code=eq.' + encodeURIComponent(b.replaces.code) + '&token=eq.' + encodeURIComponent(b.replaces.token));
      const o = rows && rows[0];
      if (o && !o.receipt_path && ['Pendiente de pago', 'Por acordar', 'Contra entrega – por cobrar'].includes(o.payment_status)) old = o;
    }
    if (old) (old.data.items || []).forEach(it => {
      const p = products.find(x => x.id === it.productId), v = p && variantsOf(p).find(x => x.id === (it.variantId || 'v0'));
      if (v && hasStock(v, it.size)) v.stock[String(it.size)] = Number(v.stock[String(it.size)]) + 1;
    });

    // Productos, tallas y existencias
    const used = new Map(), lines = [];
    for (const it of b.items) {
      const p = products.find(x => x.id === it.productId);
      if (!p) throw new Refuse(409, 'Un producto de tu carrito ya no está disponible.');
      const vars = variantsOf(p), v = vars.find(x => x.id === it.variantId) || vars[0], size = String(it.size);
      if (!(v.sizes || []).map(String).includes(size)) throw new Refuse(409, 'La talla ' + size + ' de ' + p.name + ' ya no está disponible.');
      const k = p.id + '|' + v.id + '|' + size; used.set(k, (used.get(k) || 0) + 1);
      if (hasStock(v, size) && used.get(k) > Number(v.stock[size])) throw new Refuse(409, p.name + ' (talla ' + size + ') se agotó o no alcanza para tu pedido.');
      lines.push({ p, v, size, k });
    }

    // ¿Cliente nuevo? (por número de identificación). Un cliente nuevo no paga envío en ningún producto.
    const hist = await history(sb, docKey, old && old.id);
    const previousOrders = hist.previous;
    const customerType = previousOrders ? 'Recurrente' : 'Nuevo';
    const earned = earnedIds(promos, hist);   // bonos "para la siguiente compra" que este documento ya ganó

    // Precios, descuentos y envío
    const q = Pricing.quote(lines.map(l => ({ price: Number(l.v.price), product: l.p })), promos, { method, code: b.couponCode, earned, isNew: previousOrders === 0, used: hist.used });
    const ship = shipQuote(d.settings, clean(c.department), clean(c.city), lines.map(l => l.p));
    if (ship.known && ship.cost > 0 && customerType === 'Nuevo') { ship.waived = ship.cost; ship.cost = 0; ship.reason = 'Cliente nuevo: envío gratis'; }
    if (!ship.known) throw new Refuse(400, 'No se pudo calcular el envío. Revisa el departamento.');
    const total = q.total + ship.cost;
    if (Number(b.expectedTotal) !== total) throw new Refuse(409, 'Los precios o el envío cambiaron. Revisa el total y confirma de nuevo.');

    if (method === 'cod') {
      const list = String((d.payments && d.payments.cod && d.payments.cod.cities) || '').split(',').map(normTxt).filter(Boolean);
      if (list.length && !list.some(x => normTxt(c.city).includes(x))) throw new Refuse(400, 'El pago contra entrega no está disponible para esa ciudad.');
    }
    const pub = process.env.WOMPI_PUBLIC_KEY, secret = process.env.WOMPI_INTEGRITY_SECRET;
    if (ONLINE.includes(method) && !(pub && secret)) throw new Refuse(400, 'El pago en línea no está configurado.');

    // Guardar el pedido
    const id = 'o' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), token = crypto.randomBytes(16).toString('hex'), now = new Date().toISOString();
    const status = method === 'cod' ? 'Contra entrega – por cobrar' : (method === 'wa' ? 'Por acordar' : 'Pendiente de pago');
    const label = clean(b.methodLabel, 80) || NAMES[method];
    const data = {
      id, source: 'Tienda', date: now, status: 'Nuevo', total, discounts: q.lines.map(l => ({ id: l.id, label: l.label, amount: l.amount })), promoIds: q.lines.map(l => l.id),
      shipping: { cost: ship.cost, zone: ship.zone, reason: ship.reason || '', waived: ship.waived || 0 },
      customerType, previousOrders,
      payment: { method, label, status },
      items: lines.map(l => ({ productId: l.p.id, variantId: l.v.id, name: l.p.name, variant: l.v.name || '', size: l.size, price: Number(l.v.price) })),
      customer: { name: clean(c.firstname) + ' ' + clean(c.lastname), doc: clean(c.doctype, 20) + ' ' + clean(c.docnumber, 30), email: clean(c.email), phone: clean(c.phone, 30), address: [clean(c.address), clean(c.neighborhood), clean(c.city), clean(c.department)].filter(Boolean).join(', '), notes: clean(c.notes, 300) },
      dataConsent: { accepted: true, at: now, text: clean(b.consentText, 1000) },
      policyConsent: needsPolicy ? { accepted: true, at: now, version: cur.version } : null
    };
    let code = '';
    for (let i = 0; i < 6 && !code; i++) {
      const tryCode = 'STEV-' + String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      try {
        await sb('/rest/v1/orders', { method: 'POST', headers: { Prefer: 'return=minimal' }, json: { id, code: tryCode, token, total, payment_status: status, customer_doc: docKey, data: Object.assign({ code: tryCode }, data) } });
        code = tryCode;
      } catch (e) { if (e.status !== 409) throw e; }
    }
    if (!code) throw new Refuse(500, 'No pudimos generar el código del pedido. Inténtalo de nuevo.');

    // Descontar existencias y borrar el pedido reemplazado
    const dec = new Map(); lines.forEach(l => { if (hasStock(l.v, l.size)) dec.set(l.k, [l.v, l.size, (dec.get(l.k) || [0, 0, 0])[2] + 1]); });
    dec.forEach(([v, size, n]) => { v.stock[size] = Math.max(0, Number(v.stock[size]) - n); });
    if (dec.size || old) await sb('/rest/v1/site_data?key=eq.products', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, json: { value: JSON.stringify(products), updated_at: now } });
    if (old) await sb('/rest/v1/orders?id=eq.' + encodeURIComponent(old.id), { method: 'DELETE' });

    const out = { orderId: id, code, token, total, customerType, previousOrders };
    if (ONLINE.includes(method)) {
      const reference = code + '-' + Date.now().toString(36), cents = total * 100;
      const signature = crypto.createHash('sha256').update(reference + cents + 'COP' + secret).digest('hex');
      const site = (process.env.SITE_URL || ('https://' + req.headers.host)).replace(/\/$/, '');
      const qs = new URLSearchParams({ 'public-key': pub, currency: 'COP', 'amount-in-cents': String(cents), reference, 'signature:integrity': signature, 'redirect-url': site + '/?pago=' + code + '&t=' + token, 'customer-data:email': clean(c.email), 'customer-data:full-name': clean(c.firstname) + ' ' + clean(c.lastname) });
      out.checkoutUrl = 'https://checkout.wompi.co/p/?' + qs.toString();
    }
    res.status(200).json(out);
  } catch (e) {
    if (e instanceof Refuse) return res.status(e.status).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'No pudimos registrar tu pedido. Inténtalo de nuevo.' });
  }
};
