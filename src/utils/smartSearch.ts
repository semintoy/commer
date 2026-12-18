import { ProductPublic } from '../types/ecommerce';

export function normalizeTurkish(input: string): string {
  return input
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase()
    .replace(/[^a-z0-9\s\-.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DOMAIN_SYNONYMS: Record<string, string[]> = {
  filtre: ['hepa', 'flt', 'sunger', 'siklon', 'h13', 'e11', 'zr005901'],
  torba: ['s-bag', 'sbag', 'sms', 'mikrofiber', 'bez', 'toz'],
  sarj: ['dock', 'istasyon', 'stand', 'base', 'adaptor', '20v', '19.8v'],
  robot: ['roborock', 'xiaomi', 'dreame', 'viomi', 'dock', 'e11'],
  komur: ['karbon', 'firca', 'cb', 'grafit', 'kovan'],
  rezistans: ['isitici', 'htr', 'incoloy', 'turbo', '1950w', '2200w'],
  pompa: ['tahliye', 'su', 'pmp', 'askoll', 'bayonet', 'senkron'],
  motor: ['vcm', 'vakum', 'bypass', '1600w', '1200w', 'sargi'],
  kondansator: ['kapasitor', 'cbb60', 'uf', '16uf', '450v', 'kalkis'],
  sensor: ['ntc', 'termostat', '10k', 'sicaklik'],
  kablo: ['makara', 'sarici', 'fis', 'reel', 'guc'],
};

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function tokenSimilarity(queryToken: string, candidateToken: string): number {
  if (queryToken === candidateToken) return 1;
  if (candidateToken.startsWith(queryToken) || queryToken.startsWith(candidateToken)) return 0.88;
  if (candidateToken.includes(queryToken) || queryToken.includes(candidateToken)) return 0.78;
  if (queryToken.length < 3 || candidateToken.length < 3) return 0;

  const dist = levenshtein(queryToken, candidateToken);
  const maxLen = Math.max(queryToken.length, candidateToken.length);
  const ratio = 1 - dist / maxLen;
  return ratio >= 0.58 ? ratio * 0.72 : 0;
}

export interface SmartSearchResult<T extends ProductPublic> {
  items: T[];
  isApproximate: boolean;
  matchedTerms: string[];
}

export function smartSearchProducts<T extends ProductPublic>(
  products: T[],
  rawQuery: string
): SmartSearchResult<T> {
  const normalizedQuery = normalizeTurkish(rawQuery);
  if (!normalizedQuery) {
    return { items: products, isApproximate: false, matchedTerms: [] };
  }

  const rawTokens = normalizedQuery.split(' ').filter((t) => t.length >= 2);
  const queryTokens = rawTokens.length > 0 ? rawTokens : [normalizedQuery];

  // Expand synonyms so generic queries like "filtre" or "pompa" catch technical SKUs too
  const expandedTokens = new Set<string>(queryTokens);
  for (const tok of queryTokens) {
    for (const [root, syns] of Object.entries(DOMAIN_SYNONYMS)) {
      if (tok === root || tok.startsWith(root) || syns.includes(tok)) {
        expandedTokens.add(root);
        syns.forEach((s) => expandedTokens.add(s));
      }
    }
  }

  const scored = products.map((product) => {
    const skuNorm = normalizeTurkish(product.sku);
    const techNorm = normalizeTurkish(product.technicalName);
    const barcodeNorm = normalizeTurkish(product.barcode);
    const nameNorm = normalizeTurkish(product.name);
    const brandNorm = normalizeTurkish(product.brandCompatibility);
    const catNorm = normalizeTurkish(`${product.category} ${product.subCategory}`);
    const descNorm = normalizeTurkish(`${product.description} ${product.specs ?? ''} ${product.synonyms ?? ''}`);

    let exactScore = 0;
    let fuzzyScore = 0;

    // Direct SKU / barcode / technical code hits get top priority
    if (skuNorm === normalizedQuery || barcodeNorm === normalizedQuery || techNorm === normalizedQuery) {
      exactScore += 150;
    } else if (skuNorm.includes(normalizedQuery) || techNorm.includes(normalizedQuery) || barcodeNorm.includes(normalizedQuery)) {
      exactScore += 95;
    }

    if (nameNorm.includes(normalizedQuery)) exactScore += 80;
    if (brandNorm.includes(normalizedQuery)) exactScore += 70;
    if (catNorm.includes(normalizedQuery)) exactScore += 55;
    if (descNorm.includes(normalizedQuery)) exactScore += 35;

    const allWords = `${skuNorm} ${techNorm} ${nameNorm} ${brandNorm} ${catNorm} ${descNorm}`
      .split(/[\s\-./]+/)
      .filter((w) => w.length >= 2);

    for (const token of queryTokens) {
      if (techNorm.includes(token) || skuNorm.includes(token)) exactScore += 36;
      if (nameNorm.includes(token)) exactScore += 30;
      if (brandNorm.includes(token)) exactScore += 28;
      if (catNorm.includes(token)) exactScore += 22;
      if (descNorm.includes(token)) exactScore += 14;

      let bestSim = 0;
      for (const word of allWords) {
        const sim = tokenSimilarity(token, word);
        if (sim > bestSim) bestSim = sim;
        if (bestSim >= 0.99) break;
      }
      fuzzyScore += bestSim * 28;
    }

    for (const syn of expandedTokens) {
      if (queryTokens.includes(syn)) continue;
      if (nameNorm.includes(syn) || catNorm.includes(syn) || techNorm.includes(syn)) {
        fuzzyScore += 16;
      } else if (descNorm.includes(syn)) {
        fuzzyScore += 9;
      }
    }

    return {
      product,
      exactScore,
      totalScore: exactScore + fuzzyScore,
    };
  });

  const exactMatches = scored
    .filter((entry) => entry.exactScore >= 14)
    .sort((a, b) => b.totalScore - a.totalScore);

  if (exactMatches.length > 0) {
    return {
      items: exactMatches.map((e) => e.product),
      isApproximate: false,
      matchedTerms: queryTokens,
    };
  }

  // No exact match — never say "yok", always return the closest ranked products
  const closest = scored
    .filter((entry) => entry.totalScore > 6)
    .sort((a, b) => b.totalScore - a.totalScore)
    .slice(0, 8);

  if (closest.length > 0) {
    return {
      items: closest.map((e) => e.product),
      isApproximate: true,
      matchedTerms: queryTokens,
    };
  }

  // Ultimate fallback: return highest-stock popular parts as closest suggestions
  const fallback = [...products].sort((a, b) => b.stock - a.stock).slice(0, 6);
  return {
    items: fallback,
    isApproximate: true,
    matchedTerms: queryTokens,
  };
}
