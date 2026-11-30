// Panier assisté : pour chaque article d'une commande Collect, un lien qui
// ouvre directement le bon produit (ou sa recherche) sur le site du magasin.
// L'utilisateur l'ajoute lui-même au panier : aucun identifiant, aucun paiement
// ne passe par l'app.
import { RULES } from './match-rules.js';
import { CRAFTED_APP } from './data.js';

export const SHOPS = {
  delhaize: {
    origin: 'https://www.delhaize.be',
    // Fiches lues en néerlandais : la même adresse en /fr/ s'ouvre en français.
    product: (url) => url.replace('/nl/shop/', '/fr/shop/'),
    search: (q) => `https://www.delhaize.be/fr/shop/search?text=${encodeURIComponent(q)}`,
    cart: 'https://www.delhaize.be/fr/checkout', // page « Mon panier » (vérifiée le 14 oct. 2026)
    cartLabel: 'Ouvrir mon panier Delhaize',
  },
  // Collect&Go (Colruyt) : la recherche a son adresse (/fr/recherche?searchTerm=…,
  // vue le 25 oct. 2026). Les fiches produits, elles, utilisent un numéro interne
  // absent des données Colruyt : pas de lien direct vers la fiche. Un article qui n'a
  // qu'un nom néerlandais (info.fr === false) est cherché avec les mots français de l'app.
  colruyt: {
    origin: 'https://www.collectandgo.be',
    search: (q) => `https://www.collectandgo.be/fr/recherche?${new URLSearchParams({ searchTerm: q })}`,
    cart: 'https://www.collectandgo.be/fr/home',
    cartLabel: 'Finaliser sur Collect&Go',
    short: true, // recherche courte : les noms mélangent parfois français et néerlandais
  },
  // Crafted : uniquement une app (pas de site ni de lien par produit). On copie le nom de
  // l'article Colruyt qu'il revend ; on le colle dans la recherche de l'app.
  crafted: {
    origin: 'https://craftedbelgium.com',
    search: () => CRAFTED_APP,
    cart: CRAFTED_APP,
    cartLabel: 'Ouvrir Crafted',
    copyOnly: true,
    short: true,
    freshByName: true, // fruits et légumes : ses propres noms (« Tomates Fraîches »), pas ceux de Colruyt
  },
};

// Petits mots, mots néerlandais glissés dans les noms français (« en porties », « korst ») et
// rayons (« surgelés » n'est pas dans le nom des produits) : une recherche Collect&Go qui les
// contient ne trouve rien.
const FILLER = new Set(['en', 'de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'et', 'au', 'aux', 'a', 'à', 'avec', 'sans', 'pour',
  'porties', 'portions', 'korst', 'stuks', 'st', 'zak', 'met', 'van', 'voor', 'vers', 'surgelé', 'surgelés', 'surgelée', 'surgelées', 'diepvries']);
/** Recherche courte : les 3 premiers mots utiles. */
export function shortQuery(q) {
  const words = String(q).split(/[\s,]+/).map((w) => w.replace(/^[dl]'/i, '')).filter((w) => w && !FILLER.has(w.toLowerCase()));
  return words.slice(0, 3).join(' ') || String(q).trim();
}

/** Nom d'article → texte de recherche : sans la marque maison, le format ni les détails après « | ». */
export function searchText(article) {
  return article
    .split('|')[0]
    .replace(/\b(EVERYDAY|BONI|BONI SELECTION|Delhaize|365|Taste of Inspirations)\b/gi, '')
    .replace(/[±~]?\s*\d+([.,]\d+)?\s*(x\s*\d+([.,]\d+)?\s*)?(kg|g|gr|l|cl|ml|st|pc|pièces?|stuks?)\b\.?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------- Liens directs appris (Collect&Go) ----------
// Le format des adresses de produits Collect&Go n'est pas public et l'app ne
// visite jamais le site avec un robot. L'utilisateur colle une fois l'adresse
// d'un produit qu'il a ouvert lui-même : l'app y retrouve le numéro de
// l'article et en déduit le modèle pour tous les autres.
export const slugify = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Modèle de lien à partir d'une adresse collée.
 * refs : numéros connus de ce produit ({ id, art, tech }) ; name : son nom.
 * → { tpl, key } (tpl contient {key} et éventuellement {slug}) ou null.
 */
export function learnTemplate(url, refs, name) {
  let u;
  try { u = new URL(String(url).trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const href = u.href;
  for (const key of ['id', 'art', 'tech']) {
    const v = refs?.[key] != null ? String(refs[key]) : '';
    if (v.length < 3) continue;
    const re = new RegExp(`(^|[^0-9])${v}(?=[^0-9]|$)`);
    const m = href.match(re);
    if (!m) continue;
    let tpl = href.slice(0, m.index + m[1].length) + `{${key}}` + href.slice(m.index + m[0].length);
    // Un morceau d'adresse qui reprend le nom du produit devient {slug}.
    const words = slugify(name).split('-').filter((w) => w.length > 2);
    tpl = tpl.replace(/[^/?=&]+/g, (seg) => {
      if (seg.includes('{')) return seg;
      const hits = words.filter((w) => seg.toLowerCase().includes(w)).length;
      return hits >= 2 ? '{slug}' : seg;
    });
    return { tpl, key };
  }
  return null;
}

/** Adresse d'un produit d'après le modèle appris (null s'il manque le numéro). */
export function fillTemplate(t, refs, name) {
  const v = t && refs?.[t.key];
  if (v == null || v === '') return null;
  return t.tpl.replace(`{${t.key}}`, encodeURIComponent(v)).replace('{slug}', slugify(name) || 'produit');
}

/**
 * Lien à ouvrir pour une ligne du plan dans une enseigne.
 * templates : modèles appris par enseigne ({ colruyt: { tpl, key } }).
 * → { url, kind: 'product' | 'search', query }
 */
export function orderLink(chain, line, templates = {}) {
  const shop = SHOPS[chain];
  if (!shop) return null;
  const info = line.info ?? {};
  const learned = info.kind !== 'estimate' && fillTemplate(templates[chain], info.ref, info.article ?? line.product.name);
  if (learned) return { url: learned, kind: 'product', query: info.article ?? line.product.name };
  // Lien direct seulement si le prix vient bien de cette enseigne.
  if (info.url && info.kind !== 'estimate') {
    const url = info.url.startsWith('/') ? shop.origin + info.url : info.url;
    return { url: shop.product ? shop.product(url) : url, kind: 'product', query: info.article ?? line.product.name };
  }
  // Équivalent : son nom (en français) ; article d'une autre enseigne : son nom sans la marque maison ni le format.
  const fresh = shop.freshByName && line.product.cat === 0;
  const fromArticle = !fresh && info.article && (info.kind !== 'estimate' || info.est) && (shop.articleSearch !== false || info.eq) && info.fr !== false ? searchText(info.article) : '';
  const full = fromArticle || RULES[line.product.id]?.q || searchText(line.product.name.replace(/\s*\(.*\)$/, '')) || line.product.name;
  const query = shop.short ? shortQuery(full) : full;
  return { url: shop.search(query), kind: 'search', query };
}
