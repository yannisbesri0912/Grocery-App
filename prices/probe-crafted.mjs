// Sonde : que publie Crafted (craftedbelgium.com) ? Quelques pages seulement, une requête toutes les 2 s.
import { writeFileSync, mkdirSync } from 'node:fs';
const UA = { 'User-Agent': 'Mozilla/5.0 (GroceryOpti; +https://github.com/yannisbesri0912/Grocery-App)', 'Accept-Language': 'fr-BE,fr;q=0.9' };
const out = {};
async function get(url) {
  try {
    const res = await fetch(url, { headers: UA, redirect: 'follow' });
    const text = await res.text();
    out[url] = { status: res.status, final: res.url, type: res.headers.get('content-type'), len: text.length, body: text.slice(0, 120000) };
  } catch (e) { out[url] = { error: String(e) }; }
  await new Promise((r) => setTimeout(r, 2000));
}
await get('https://craftedbelgium.com/robots.txt');
await get('https://craftedbelgium.com/');
await get('https://craftedbelgium.com/sitemap.xml');
// Liens internes de la page d'accueil (boutique, produits, CGV) : on en lit jusqu'à 8.
const home = out['https://craftedbelgium.com/']?.body ?? '';
const links = [...new Set([...home.matchAll(/href="([^"#]+)"/g)].map((m) => new URL(m[1], 'https://craftedbelgium.com/').href)
  .filter((u) => u.startsWith('https://craftedbelgium.com/') && !/\.(css|js|png|jpe?g|svg|webp|ico|woff2?)(\?|$)/.test(u)))].slice(0, 8);
for (const u of links) await get(u);
// Adresses d'API vues dans les scripts de la page.
out.apiHints = [...new Set([...home.matchAll(/https?:\/\/[a-z0-9.-]+\/[^"'\s)]*(api|graphql|products|shop|store)[^"'\s)]*/gi)].map((m) => m[0]))].slice(0, 40);
mkdirSync('data-raw', { recursive: true });
writeFileSync('data-raw/crafted-probe.json', JSON.stringify(out, null, 1));
for (const [k, v] of Object.entries(out)) console.log(k, v.status ?? '', v.len ?? '', v.error ?? '');
