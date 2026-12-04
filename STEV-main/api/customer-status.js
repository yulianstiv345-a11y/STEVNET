/* Dice si un documento es de un cliente nuevo y qué bonos ya ganó. No devuelve ningún dato de la persona. */
const { sb, siteData } = require('../lib/sb');
const { docKey, validDoc, history, earnedIds } = require('../lib/customer');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const key = docKey(b.doc);
    if (!validDoc(key)) return res.status(400).json({ error: 'Documento no válido.' });
    const [h, d] = await Promise.all([history(sb, key), siteData(['promos'])]);
    res.status(200).json({ isNew: h.previous === 0, earned: earnedIds(Array.isArray(d.promos) ? d.promos : [], h), used: h.used });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo consultar.' });
  }
};
