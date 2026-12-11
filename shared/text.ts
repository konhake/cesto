/** Normalização de texto para pesquisa: sem acentos, minúsculas, espaços simples. */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9%.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'com', 'em', 'para', 'c', 's']);

/** Palavras significativas (sem stopwords nem números soltos de quantidade). */
export function tokens(s: string): string[] {
  return normalize(s)
    .split(' ')
    .filter((t) => t.length > 0 && !STOP.has(t));
}

/** Plural simples PT: "pizzas" → "pizza", "limoes" → "limao", "papeis" → "papel". */
export function stem(t: string): string {
  if (t.length <= 3) return t;
  if (t.endsWith('oes') || t.endsWith('aes')) return t.slice(0, -3) + 'ao';
  if (t.endsWith('eis')) return t.slice(0, -3) + 'el';
  if (t.endsWith('res') || t.endsWith('zes') || t.endsWith('les')) return t.slice(0, -2);
  if (t.endsWith('ns')) return t.slice(0, -2) + 'm';
  if (t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}

/**
 * Verdadeiro se cada palavra da pesquisa aparece no texto (como início de palavra,
 * comparando singular/plural).
 */
export function matchesQuery(query: string, text: string): boolean {
  return matchesWords(queryWords(query), textWords(text));
}

export function queryWords(query: string): string[] {
  return tokens(query).map(stem);
}

export function textWords(text: string): string[] {
  return tokens(text).map(stem);
}

export function matchesWords(q: readonly string[], words: readonly string[]): boolean {
  if (q.length === 0) return false;
  return q.every((qt) => words.some((w) => w.startsWith(qt)));
}

/** Semelhança de Jaccard entre conjuntos de palavras (0..1). */
export function similarity(a: string, b: string): number {
  const A = new Set(tokens(a).map(stem).filter((t) => !/^\d/.test(t)));
  const B = new Set(tokens(b).map(stem).filter((t) => !/^\d/.test(t)));
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

/** "Pizza MARGARITA pingo doce" → "Pizza Margarita Pingo Doce" (para nomes em maiúsculas). */
export function titleCase(s: string): string {
  const small = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'em', 'a', 'o', 'para', 'sem']);
  return s
    .toLowerCase()
    .split(/(\s+)/)
    .map((w, i) => {
      if (/^\s+$/.test(w)) return w;
      if (i > 0 && small.has(w)) return w;
      if (/^\d/.test(w)) return w.replace(/(\d)(g|kg|ml|cl|l|un)$/i, (_, d: string, u: string) => d + u.toLowerCase());
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join('');
}
