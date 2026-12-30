// Vercel Serverless Function: /api/chat.js
// Proxies AI provider API calls server-side to avoid browser CORS errors.
// Zero dependencies — uses Node 18+ built-in fetch (streaming SSE & JSON).

export const config = {
  runtime: 'edge',
};

function isBlockedHostname(hostname) {
  const h = hostname.toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  );
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonError(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonError(405, 'Method not allowed. Use POST.');
  }

  let payload;
  try {
    payload = await req.json();
  } catch {
    return jsonError(400, 'Invalid JSON body.');
  }

  const { url, method = 'POST', headers = {}, body } = payload || {};
  if (!url || typeof url !== 'string') {
    return jsonError(400, 'Missing target "url".');
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return jsonError(400, 'Invalid target URL.');
  }

  if (parsed.protocol !== 'https:' || isBlockedHostname(parsed.hostname)) {
    return jsonError(403, 'Target URL must be a public https:// endpoint.');
  }

  // Forward only safe request headers
  const outHeaders = new Headers();
  const allowed = ['content-type', 'authorization', 'x-api-key', 'anthropic-version', 'accept'];
  for (const [k, v] of Object.entries(headers || {})) {
    if (allowed.includes(k.toLowerCase()) && typeof v === 'string') {
      outHeaders.set(k, v);
    }
  }
  if (!outHeaders.has('content-type') && body !== undefined) {
    outHeaders.set('content-type', 'application/json');
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      method: method === 'GET' ? 'GET' : 'POST',
      headers: outHeaders,
      body: method === 'GET' ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
    });

    const respHeaders = new Headers(CORS_HEADERS);
    const ct = upstream.headers.get('content-type');
    if (ct) respHeaders.set('Content-Type', ct);
    const ra = upstream.headers.get('retry-after');
    if (ra) respHeaders.set('Retry-After', ra);
    respHeaders.set('Cache-Control', 'no-cache');

    return new Response(upstream.body, {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch (err) {
    return jsonError(502, 'Upstream request failed: ' + (err?.message || 'Unknown error'));
  }
}
