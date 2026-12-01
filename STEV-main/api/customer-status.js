/* Dice si un documento corresponde a un cliente nuevo. Solo responde sí/no: no devuelve ningún dato de la persona. */
const { sb } = require('../lib/sb');
const { docKey, validDoc, countPrevious } = require('../lib/customer');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const key = docKey(b.doc);
    if (!validDoc(key)) return res.status(400).json({ error: 'Documento no válido.' });
    res.status(200).json({ isNew: (await countPrevious(sb, key)) === 0 });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo consultar.' });
  }
};
