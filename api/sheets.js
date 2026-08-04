const ALLOWED_GET = new Set(['health', 'menu', 'orders']);
const ALLOWED_POST = new Set(['createOrder', 'updateStatus', 'cancelOrder', 'settleDebt']);

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  const scriptUrl = process.env.GOOGLE_SCRIPT_URL;
  const token = process.env.GOOGLE_SCRIPT_TOKEN;
  if (!scriptUrl || !token) {
    return res.status(500).json({ ok: false, error: 'Environment Variables Google Script belum tersedia.' });
  }

  try {
    if (req.method === 'GET') {
      const action = String(req.query.action || 'health');
      if (!ALLOWED_GET.has(action)) return res.status(400).json({ ok: false, error: 'Action GET tidak diizinkan.' });
      const upstream = new URL(scriptUrl);
      upstream.searchParams.set('action', action);
      if (action !== 'health') upstream.searchParams.set('token', token);
      if (req.query.limit) upstream.searchParams.set('limit', String(req.query.limit));
      const response = await fetch(upstream, { redirect: 'follow', cache: 'no-store' });
      const text = await response.text();
      const payload = JSON.parse(text);
      return res.status(response.ok ? 200 : response.status).json(payload);
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const action = String(body.action || req.query.action || '');
      if (!ALLOWED_POST.has(action)) return res.status(400).json({ ok: false, error: 'Action POST tidak diizinkan.' });
      const response = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...body, action, token }),
        redirect: 'follow',
        cache: 'no-store'
      });
      const text = await response.text();
      const payload = JSON.parse(text);
      return res.status(response.ok ? 200 : response.status).json(payload);
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'Metode tidak didukung.' });
  } catch (error) {
    console.error('Google Sheets proxy error', error);
    return res.status(502).json({ ok: false, error: error.message || 'Gagal menghubungi Google Apps Script.' });
  }
};
