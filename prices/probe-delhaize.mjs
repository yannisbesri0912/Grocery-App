// Sonde : la recherche par rayon de Delhaize répond 400 depuis fin oct. 2026 ; que demande-t-elle ?
import { writeFileSync, mkdirSync } from 'node:fs';
import { openBrowser, acceptCookies, sleep } from './browser.mjs';
const out = { requests: [], calls: [] };
const { browser, context } = await openBrowser();
try {
  const page = await context.newPage();
  page.on('request', (r) => {
    if (/graphql|operationName=/.test(r.url()) && out.requests.length < 12) out.requests.push({ method: r.method(), url: decodeURIComponent(r.url()).slice(0, 3000), post: (r.postData() ?? '').slice(0, 3000), headers: r.headers() });
  });
  await page.goto('https://www.delhaize.be/fr/shop', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await acceptCookies(page);
  await sleep(3000);
  await page.goto('https://www.delhaize.be/fr/c/v2FRU', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  await page.waitForResponse((r) => /GetCategoryProductSearch/.test(r.url()), { timeout: 20000 }).catch(() => {});
  await sleep(3000);
  const cat = out.requests.find((r) => /GetCategoryProductSearch/.test(r.url));
  out.title = await page.title();
  if (cat) {
    const raw = cat.url;
    // Rejouer tel quel, puis avec page 1, puis avec un autre rayon : qui répond 400 ?
    const tries = [['tel quel', {}], ['page 1', { pageNumber: 1 }], ['rayon v2DAI', { category: 'v2DAI' }], ['pageSize 50', { pageSize: 50 }], ['lang fr', { lang: 'fr' }]];
    for (const [name, v] of tries) {
      const r = await page.evaluate(async ([url, v]) => {
        const x = new URL(url, location.origin);
        const vars = JSON.parse(x.searchParams.get('variables') ?? '{}');
        x.searchParams.set('variables', JSON.stringify({ ...vars, ...v }));
        const res = await fetch(x, { headers: { 'content-type': 'application/json', 'apollo-require-preflight': 'true' } });
        return { status: res.status, body: (await res.text()).slice(0, 1500), vars: Object.keys(vars) };
      }, [raw, v]);
      out.calls.push({ name, ...r });
      await sleep(1500);
    }
  }
} finally { await browser.close(); }
mkdirSync('data-raw', { recursive: true });
writeFileSync('data-raw/delhaize-probe.json', JSON.stringify(out, null, 1));
console.log(out.title, out.requests.length, out.calls.map((c) => `${c.name}:${c.status}`).join(' '));
