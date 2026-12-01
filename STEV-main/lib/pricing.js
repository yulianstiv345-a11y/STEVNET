/* Motor de precios y promociones. Lo usan la tienda (navegador) y el servidor,
   para que el total que ve el cliente sea exactamente el que se cobra. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StevPricing = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const ONLINE = ['card', 'pse', 'wallet'];
  const methodGroup = m => (ONLINE.includes(m) ? 'online' : (m || ''));
  const normCode = c => String(c || '').trim().toUpperCase();
  // Fecha de hoy en Colombia (UTC-5), formato AAAA-MM-DD
  const today = now => new Date((now || Date.now()) - 5 * 3600e3).toISOString().slice(0, 10);

  function isLive(p, now) {
    if (!p || !p.active) return false;
    const d = today(now);
    return !(p.start && d < p.start) && !(p.end && d > p.end);
  }
  function categoriesOf(prod) {
    if (!prod) return [];
    return Array.isArray(prod.categories) && prod.categories.length ? prod.categories : (prod.category ? [prod.category] : []);
  }
  function applies(promo, prod) {
    if (promo.scope === 'category') return categoriesOf(prod).includes(promo.category);
    if (promo.scope === 'products') return !!prod && (promo.productIds || []).includes(prod.id);
    return true;
  }

  // Ahorro que daría una promo sobre las unidades que aún no usan otra promo
  function itemOffer(promo, units) {
    const free = units.filter(u => !u.used && applies(promo, u.product)).sort((a, b) => b.price - a.price);
    const cuts = [];
    if (promo.type === 'nxm') {
      const get = Math.floor(Number(promo.get)), pay = Math.floor(Number(promo.pay));
      if (!(get >= 2 && pay >= 1 && pay < get)) return null;
      for (let i = 0; i + get <= free.length; i += get) {
        free.slice(i, i + get).forEach((u, j) => cuts.push({ u, amount: j >= pay ? u.net : 0 }));
      }
    } else if (promo.type === 'percent') {
      const pct = Math.min(100, Math.max(0, Number(promo.percent) || 0));
      free.forEach(u => cuts.push({ u, amount: Math.round(u.net * pct / 100) }));
    }
    const total = cuts.reduce((a, c) => a + c.amount, 0);
    return total > 0 ? { promo, cuts, total } : null;
  }

  // Descuento sobre el total elegible (bonos y descuentos por método de pago)
  function orderOffer(promo, units) {
    const list = units.filter(u => u.net > 0 && applies(promo, u.product));
    const base = list.reduce((a, u) => a + u.net, 0);
    const raw = promo.type === 'percent'
      ? Math.round(base * Math.min(100, Math.max(0, Number(promo.percent) || 0)) / 100)
      : (promo.type === 'fixed' ? Math.max(0, Math.round(Number(promo.amount) || 0)) : 0);
    const total = Math.min(base, raw);
    return total > 0 ? { promo, list, base, total } : null;
  }
  function spread(offer) {
    let left = offer.total;
    offer.list.forEach((u, i) => {
      const cut = i === offer.list.length - 1 ? left : Math.min(left, Math.round(offer.total * u.net / offer.base));
      u.net -= cut; left -= cut;
    });
  }
  const best = offers => offers.filter(Boolean).sort((a, b) => b.total - a.total)[0];

  /* items: [{ price, product }]  (una entrada por par)
     opts:  { method, code, now } */
  function quote(items, promos, opts) {
    opts = opts || {};
    const units = items.map(i => ({ price: Number(i.price) || 0, net: Number(i.price) || 0, product: i.product || null, used: false }));
    const subtotal = units.reduce((a, u) => a + u.price, 0);
    const code = normCode(opts.code), group = methodGroup(opts.method);
    const live = (promos || []).filter(p => isLive(p, opts.now) && p.type !== 'info');
    const usable = live.filter(p => subtotal >= (Number(p.minSubtotal) || 0) && (!normCode(p.code) || normCode(p.code) === code));
    const lines = [];
    const add = o => lines.push({ id: o.promo.id, badge: o.promo.badge || '', label: o.promo.title || o.promo.badge || 'Promoción', amount: o.total });

    // 1) 2x1 y porcentajes por producto: cada par usa solo una (la que más ahorra)
    let pool = usable.filter(p => !p.payMethod && (p.type === 'nxm' || p.type === 'percent'));
    for (;;) {
      const o = best(pool.map(p => itemOffer(p, units)));
      if (!o) break;
      o.cuts.forEach(c => { c.u.used = true; c.u.net -= c.amount; });
      add(o);
      pool = pool.filter(p => p !== o.promo);
    }
    // 2) Un solo bono de valor fijo (el mayor)
    const bonus = best(usable.filter(p => !p.payMethod && p.type === 'fixed').map(p => orderOffer(p, units)));
    if (bonus) { spread(bonus); add(bonus); }
    // 3) Un solo descuento por método de pago (el mayor)
    const pay = group ? best(usable.filter(p => p.payMethod === group).map(p => orderOffer(p, units))) : null;
    if (pay) { spread(pay); add(pay); }

    const total = units.reduce((a, u) => a + u.net, 0);
    let codeStatus = '';
    if (code) {
      if (lines.some(l => { const p = live.find(x => x.id === l.id); return p && normCode(p.code) === code; })) codeStatus = 'ok';
      else codeStatus = live.some(p => normCode(p.code) === code) ? 'unmet' : 'invalid';
    }
    return { subtotal, discount: subtotal - total, total, lines, codeStatus };
  }

  return { quote, isLive, applies, methodGroup, categoriesOf, today };
});
