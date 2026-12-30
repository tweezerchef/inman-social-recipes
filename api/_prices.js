// Price updates from the morning invoice check. They arrive in prices/updates.json, which is public,
// so every batch is locked with this site's public key. Only this site can open one, and all it can
// ever do with it is change prices on supplier offers that already exist.
const crypto = require('crypto');
let FILE = { batches: [] }; try { FILE = require('../prices/updates.json') } catch (e) { console.error('price file', e.message) }
const MAX = 0.4, bare = s => String(s ?? '').trim().replace(/^0+/, ''), fin = n => typeof n === 'number' && isFinite(n);

async function key(q) {
  let [r] = await q('select priv,pub from pricekey limit 1');
  if (!r) {
    const k = crypto.generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    await q('insert into pricekey(one,priv,pub) values(true,$1,$2) on conflict(one) do nothing', [k.privateKey, k.publicKey]);
    [r] = await q('select priv,pub from pricekey limit 1');
  }
  return r;
}
function unlock(b, priv) {
  const B = s => Buffer.from(String(s), 'base64'), k = crypto.privateDecrypt({ key: priv, oaepHash: 'sha256' }, B(b.key)), d = crypto.createDecipheriv('aes-256-gcm', k, B(b.iv));
  d.setAAD(Buffer.from(String(b.id))); d.setAuthTag(B(b.tag)); return JSON.parse(Buffer.concat([d.update(B(b.data)), d.final()]).toString('utf8'));
}
// why an item can't be used, or '' when it can
function why(it, p, o) {
  if (!p) return 'not in the app'; if (!o) return 'supplier not on this item';
  if (String(it.vendor) !== String(o.vendor) || !bare(o.sku) || bare(it.sku) !== bare(o.sku)) return 'item number does not match';
  if (it.packQty !== o.packQty || it.packUnit !== o.packUnit) return 'pack size does not match';
  if (!fin(it.price) || it.price <= 0 || !fin(it.updated) || it.updated > Date.now() + 2 * 864e5) return 'bad price or date';
  if ((o.updated || 0) > it.updated) return 'the app has a newer price';
  if (o.price > 0 && Math.abs(it.price - o.price) / o.price > MAX) return 'more than 40% different';
  return '';
}
// fields: id = product, offer = supplier entry on it
async function run(q, tx) {
  const L = (FILE.batches || []).filter(b => /^[\w-]{6,60}$/.test(b?.id || '')); if (!L.length) return;
  const have = new Set((await q('select id from pricebatch where id=any($1)', [L.map(b => b.id)])).map(r => r.id)), todo = L.filter(b => !have.has(b.id)); if (!todo.length) return;
  const { priv } = await key(q);
  for (const b of todo) {
    let items; try { items = unlock(b, priv).items; if (!Array.isArray(items) || items.length > 1000) throw Error('bad list') } catch (e) { console.error('price batch', b.id, e.message); await q('insert into pricebatch(id,applied,skipped,ok) values($1,0,0,false) on conflict(id) do nothing', [b.id]); continue }
    await tx(async sql => {
      await sql('select pg_advisory_xact_lock(7102)'); if ((await sql('select 1 from pricebatch where id=$1', [b.id])).length) return;
      let n = 0; const skip = [];
      for (const it of items) {
        const [r] = await sql('select data from docs where coll=\'products\' and id=$1 and not deleted', [String(it?.id)]), p = r?.data, k = String(it?.offer), o = p && Object.hasOwn(p.offers || {}, k) ? p.offers[k] : null, no = why(it || {}, p, o);
        if (no) { skip.push([String(p?.name || it?.id).slice(0, 60), no]); continue }
        const nw = { ...o, price: it.price, updated: it.updated, src: String(it.src || 'Invoice').slice(0, 60), ...(it.price !== o.price ? { prev: o.price } : {}) };
        await sql('update docs set data=$2,seq=nextval(\'doc_seq\'),updated=now() where coll=\'products\' and id=$1', [String(it.id), JSON.stringify({ ...p, offers: { ...p.offers, [k]: nw } })]); n++;
        if (it.price !== o.price) await sql('insert into log(who,op,path,label) values(\'Invoice check\',\'changed\',$1,$2)', ['products/' + it.id, `${p.name}: $${o.price} to $${it.price}`.slice(0, 90)]);
      }
      for (const [nm, w] of skip.slice(0, 40)) await sql('insert into log(who,op,path,label) values(\'Invoice check\',\'skipped\',\'products/-\',$1)', [`${nm}: ${w}`.slice(0, 110)]);
      await sql('insert into pricebatch(id,applied,skipped,ok) values($1,$2,$3,true)', [b.id, n, skip.length]);
    });
  }
}
const SQL = `
      create table if not exists pricekey(one boolean primary key default true check(one), priv text not null, pub text not null);
      create table if not exists pricebatch(id text primary key, applied int not null, skipped int not null, ok boolean not null, at timestamptz not null default now());`;
module.exports = { SQL, run, key, unlock, why };
