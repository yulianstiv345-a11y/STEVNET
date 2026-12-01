/* Le dice a la tienda a qué Supabase conectarse y si hay pagos en línea (Wompi). Solo datos públicos. */
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const raw = String(process.env.SUPABASE_URL || '').trim(), anon = String(process.env.SUPABASE_ANON_KEY || '').trim();
  let url = '';
  try { url = raw ? new URL(raw).origin : ''; } catch (e) { url = ''; }   // quita cualquier "/rest/v1/" u otra cola
  if (!url || !anon) return res.status(200).json({ cloud: false });
  const pub = process.env.WOMPI_PUBLIC_KEY || '';
  res.status(200).json({
    cloud: true, supabaseUrl: url, supabaseAnonKey: anon,
    wompi: !!(pub && process.env.WOMPI_INTEGRITY_SECRET),
    wompiTest: pub.startsWith('pub_test_')
  });
};
