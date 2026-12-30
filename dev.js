// Runs the site on this computer: DATABASE_URL=... SETUP_CODE=... npm run dev
const http = require('http'), fs = require('fs'), path = require('path'), api = require('./api/index.js');
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }, root = path.join(__dirname, 'public');
const H = require('./vercel.json').headers[0].headers;
http.createServer((q, r) => { for (const h of H) r.setHeader(h.key, h.value); if (q.url.startsWith('/api/')) return api(q, r); const f = path.normalize(path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() } r.setHeader('Content-Type', T[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r) }).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
