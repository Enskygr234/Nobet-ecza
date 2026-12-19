// Nöbetçi eczane verisini çekip data/il/<il>.json dosyalarına yazar. Node 20+, paket ve anahtar gerekmez.
//   node scripts/fetch.mjs                  → 81 il
//   node scripts/fetch.mjs --test istanbul  → tek il, dosya yazmaz
// Kaynak: https://api.teknikzeka.net/eczane/

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const API = 'https://api.teknikzeka.net/eczane/api.php?islem=nobetci';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (kind, text) => { if (process.env.GITHUB_ACTIONS) console.log(`::${kind}::${String(text).replace(/\s+/g, ' ').slice(0, 900)}`); };

const clean = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : null; };
// "2026-12-19 18:00:00" Türkiye saatidir
const iso = (v) => { const m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d)/.exec(v || ''); return m ? `${m[1]}T${m[2]}:00+03:00` : ''; };
const ascii = (s) => clean(s).toLocaleLowerCase('tr').replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c])).replace(/[^a-z]/g, '');
const title = (s) => clean(s).toLocaleLowerCase('tr').replace(/(^|[\s(/-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('tr'));

export function normalize(r) {
  let lat = num(r.lat), lng = num(r.lon);
  if (!(lat > 35 && lat < 43 && lng > 25 && lng < 45.5)) { lat = null; lng = null; }
  let ad = clean(r.name);
  if (ad && !/eczane/i.test(ascii(ad))) ad += ' ECZANESİ';
  let tel = clean(r.phone).replace(/\D/g, '');
  if (tel.length === 10) tel = '0' + tel;
  if (tel.length < 7) tel = '';
  const bas = iso(r.workdate), bit = iso(r.shiftend);
  return {
    ad,
    ilce: title(clean(r.district).replace(/\s*\(.*\)$/, '')), // "ADALAR (TİLLO)" → "Adalar"
    adres: clean(r.address), telefon: tel, lat, lng,
    tarif: bas && bit ? `Nöbet saati: ${bas.slice(11, 16)} - ${bit.slice(11, 16)}${bit.slice(0, 10) > bas.slice(0, 10) ? ' (ertesi gün)' : ''}` : '',
    bas, bit, gun: clean(r.snapshot_date)
  };
}

const key = (e) => e.telefon + '|' + e.ad + '|' + e.bas;

// Yeni listeye, bir önceki günün nöbeti hâlâ süren eczanelerini ekler; bitmiş nöbetleri atar.
export function merge(fresh, old, now) {
  const have = new Set(fresh.map(key));
  const day = fresh.reduce((m, e) => (e.gun > m ? e.gun : m), '');
  const kept = old.filter((e) => e.bit && e.gun && e.gun < day && !have.has(key(e)));
  return [...fresh, ...kept]
    .filter((e) => e.ad && e.bit && Date.parse(e.bit) > now)
    .sort((a, b) => a.ilce.localeCompare(b.ilce, 'tr') || a.ad.localeCompare(b.ad, 'tr'));
}

async function get(il, tries = 3) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(API + (il ? '&il=' + il : ''), {
        headers: { Accept: 'application/json', 'User-Agent': 'nobet-ecza/2.0 (+https://github.com/Enskygr234/Nobet-ecza)' },
        signal: AbortSignal.timeout(30000)
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 150)}`);
      const body = JSON.parse(text);
      if (!Array.isArray(body.sonuc)) throw new Error('eczane listesi yok');
      return body;
    } catch (e) {
      console.log(`${il || 'toplu'}: ${e.message} ${e.cause?.code || ''}`);
      if (i >= tries - 1) throw e;
      await sleep(20000);
    }
  }
}

async function main() {
  const iller = JSON.parse(await readFile(path.join(root, 'data', 'iller.json'), 'utf8'));
  const ti = process.argv.indexOf('--test');
  if (ti > -1) {
    const b = await get(ascii(process.argv[ti + 1] || 'istanbul').toUpperCase());
    console.log(b.snapshot, b.sonuc.length, b.sonuc.slice(0, 2).map(normalize));
    return;
  }

  // Önce tek istekle bütün Türkiye; eksik kalan iller ayrıca sorulur
  const by = new Map();
  const put = (rows) => rows.forEach((r) => { const k = ascii(r.city); if (!by.has(k)) by.set(k, []); by.get(k).push(r); });
  try { const all = await get(''); put(all.sonuc); console.log(`Tek istek: ${all.snapshot}, ${all.sonuc.length} eczane, ${by.size} il`); }
  catch (e) { console.log('Toplu istek olmadı: ' + e.message); }

  await mkdir(path.join(root, 'data', 'il'), { recursive: true });
  const now = Date.now();
  let ok = 0, toplam = 0, down = 0; const bad = [];
  for (const il of iller) {
    const k = ascii(il.slug), file = path.join(root, 'data', 'il', il.slug + '.json');
    try {
      let rows = by.get(k);
      if (!rows) {
        if (down >= 3) throw new Error('API cevap vermiyor'); // servis kapalıysa 81 kez deneyip yorma
        try { rows = (await get(k.toUpperCase(), 1)).sonuc; down = 0; } catch (e) { down++; throw e; }
        await sleep(1500);
      }
      const fresh = rows.map(normalize);
      const old = await readFile(file, 'utf8').then((t) => JSON.parse(t).eczaneler, () => []);
      const eczaneler = merge(fresh, old, now);
      if (!eczaneler.length) throw new Error('süren nöbet yok');
      await writeFile(file, JSON.stringify({ il: il.ad, updatedAt: new Date(now).toISOString(), sample: false, eczaneler }) + '\n');
      ok++; toplam += eczaneler.length;
    } catch (e) { bad.push(il.ad + ': ' + e.message); } // eski dosya kalır, süresi biteni site göstermez
  }
  const msg = `${ok} il, ${toplam} eczane güncellendi` + (bad.length ? `. Alınamayan ${bad.length}: ${bad.join('; ')}` : '');
  console.log(msg); note(bad.length ? 'warning' : 'notice', msg);
  if (ok < 60) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); note('error', e.message); process.exitCode = 1; });
}
