/* Adaptador pequeño: permite reutilizar las API existentes de Vercel en Netlify. */
function toNetlify(handler) {
  return async function (event) {
    const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const req = {
      method: event.httpMethod || 'GET',
      headers,
      body: event.body || '',
      query: event.queryStringParameters || {},
      url: event.path || '/',
    };
    let statusCode = 200;
    const responseHeaders = { 'content-type': 'application/json; charset=utf-8' };
    let body = '';
    let sent = false;
    const res = {
      setHeader(name, value) { responseHeaders[String(name).toLowerCase()] = String(value); return this; },
      status(code) { statusCode = Number(code) || 200; return this; },
      json(value) { body = JSON.stringify(value); sent = true; return this; },
      end(value = '') { body = String(value); sent = true; return this; },
    };
    try {
      await handler(req, res);
      if (!sent) body = '';
    } catch (error) {
      console.error('Netlify function adapter:', error);
      statusCode = 500;
      body = JSON.stringify({ error: 'Error interno del servidor.' });
    }
    return { statusCode, headers: responseHeaders, body };
  };
}
module.exports = { toNetlify };
