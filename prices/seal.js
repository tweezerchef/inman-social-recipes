// Locks a list of price changes and adds it to prices/updates.json.
// Use: node prices/seal.js /path/outside/the/repo/changes.json
// changes.json: {"items":[{"id","offer","vendor","sku","packQty","packUnit","price","src","updated"}]}
// Never save the unlocked list inside this repository. It is public.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const src = path.resolve(process.argv[2] || ''), repo = path.resolve(__dirname, '..'), out = path.join(__dirname, 'updates.json');
if (!process.argv[2] || src.startsWith(repo + path.sep)) { console.error('Give a file outside the repository.'); process.exit(1) }
const { items } = JSON.parse(fs.readFileSync(src, 'utf8')), need = ['id', 'offer', 'vendor', 'sku', 'packQty', 'packUnit', 'price', 'src', 'updated'];
if (!Array.isArray(items) || !items.length) { console.error('No items.'); process.exit(1) }
for (const i of items) for (const k of need) if (i[k] === undefined || i[k] === '' || i[k] === null) { console.error('Missing ' + k + ' on ' + (i.id || 'an item')); process.exit(1) }
const pub = fs.readFileSync(path.join(__dirname, 'site-key.pem'), 'utf8'), id = 'p-' + new Date().toISOString().slice(0, 10) + '-' + crypto.randomBytes(4).toString('hex'), k = crypto.randomBytes(32), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
c.setAAD(Buffer.from(id));
const data = Buffer.concat([c.update(JSON.stringify({ items: items.map(i => Object.fromEntries(need.map(n => [n, i[n]]))) }), 'utf8'), c.final()]);
const file = JSON.parse(fs.readFileSync(out, 'utf8')), B = b => b.toString('base64');
file.batches = [...file.batches, { id, key: B(crypto.publicEncrypt({ key: pub, oaepHash: 'sha256' }, k)), iv: B(iv), tag: B(c.getAuthTag()), data: B(data) }].slice(-20);
fs.writeFileSync(out, JSON.stringify(file, null, 1) + '\n'); console.log(id);
