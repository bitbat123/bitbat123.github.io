const https = require('https');
function get(url) {
  return new Promise((res) => {
    const u = new URL(url);
    const r = https.request({ hostname: u.hostname, path: u.pathname, method: 'GET', timeout: 15000 }, (resp) => {
      let b = ''; resp.on('data', d => b += d); resp.on('end', () => res({ s: resp.statusCode, b }));
    });
    r.on('error', e => res({ s: 0, b: 'ERR ' + e.message }));
    r.on('timeout', () => { r.destroy(); res({ s: 0, b: 'TIMEOUT' }); });
    r.end();
  });
}
exports.main = async () => {
  const t0 = Date.now();
  const r = await get('https://ce.judge0.com/about');
  return { status: r.s, ms: Date.now() - t0, body: r.b.slice(0, 150) };
};
