/**
 * Pesquisa de produtos nos folhetos: usada nas sugestões da Lista, no "Escolher produto"
 * e na pesquisa dos Destaques.
 *
 * - Ignora acentos, maiúsculas, hífenes, pontuação e espaços a mais (via `normalize`).
 * - Divide em palavras; todas têm de aparecer, em qualquer ordem, como início de palavra
 *   ("pao bij" encontra "Pão Biju"), aceitando singular/plural ("pães", "bijus").
 * - Sinónimos de `search-synonyms.ts` ("bijou" ↔ "biju").
 * - Procura no nome, na marca e na categoria; ordena por relevância e depois por preço.
 * - Sem resultados, tenta corrigir erros de escrita (1–2 letras) e devolve "Queres dizer".
 */
import { categoryLabel, type Offer } from './offer';
import { SEARCH_SYNONYMS } from './search-synonyms';
import { normalize, queryWords, stem, textWords } from './text';

/** Grupos de sinónimos já em palavras normalizadas. */
const GROUPS: string[][][] = SEARCH_SYNONYMS.map((g) => g.map((p) => queryWords(p)).filter((w) => w.length > 0));

const MAX_VARIANTS = 12;

function indexOfSeq(hay: readonly string[], needle: readonly string[]): number {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

/** A pesquisa e as suas variantes por sinónimos (cada variante é uma lista de palavras). */
export function wordVariants(words: readonly string[]): string[][] {
  if (words.length === 0) return [];
  const out: string[][] = [[...words]];
  const seen = new Set([words.join(' ')]);
  for (let k = 0; k < out.length && out.length < MAX_VARIANTS; k++) {
    const cur = out[k]!;
    for (const group of GROUPS) {
      for (const phrase of group) {
        const at = indexOfSeq(cur, phrase);
        if (at < 0) continue;
        for (const alt of group) {
          if (alt === phrase) continue;
          const v = [...cur.slice(0, at), ...alt, ...cur.slice(at + phrase.length)];
          const key = v.join(' ');
          if (!seen.has(key) && out.length < MAX_VARIANTS) {
            seen.add(key);
            out.push(v);
          }
        }
      }
    }
  }
  return out;
}

export function queryVariants(query: string): string[][] {
  return wordVariants(queryWords(query));
}

function allIn(q: readonly string[], words: readonly string[]): boolean {
  return q.length > 0 && q.every((qt) => words.some((w) => w.startsWith(qt)));
}

/** Verdadeiro se alguma variante da pesquisa aparece nas palavras. */
export function matchesVariants(variants: readonly (readonly string[])[], words: readonly string[]): boolean {
  return variants.some((v) => allIn(v, words));
}

interface OfferFields {
  name: string[];
  nameBrand: string[];
  all: string[];
}
const fieldsCache = new WeakMap<Offer, OfferFields>();
function fields(o: Offer): OfferFields {
  let f = fieldsCache.get(o);
  if (!f) {
    const name = textWords(o.name);
    const nameBrand = [...name, ...textWords(o.brand ?? '')];
    f = { name, nameBrand, all: [...nameBrand, ...textWords(categoryLabel(o.category))] };
    fieldsCache.set(o, f);
  }
  return f;
}

/** 3 = tudo no nome · 2 = nome + marca · 1 = também na categoria · 0 = não corresponde. */
function tier(variants: readonly string[][], o: Offer): { tier: number; lead: boolean } {
  const f = fields(o);
  let best = 0;
  let lead = false;
  for (const v of variants) {
    const t = allIn(v, f.name) ? 3 : allIn(v, f.nameBrand) ? 2 : allIn(v, f.all) ? 1 : 0;
    if (t > best) best = t;
    const first = f.name[0];
    if (t > 0 && first != null && v.some((qt) => first.startsWith(qt))) lead = true;
  }
  return { tier: best, lead };
}

export interface SearchOutcome {
  offers: Offer[];
  /** Pesquisa corrigida quando a original não deu nada ("pão biju"), senão null. */
  didYouMean: string | null;
}

function rank(variants: string[][], offers: readonly Offer[]): Offer[] {
  const scored: { o: Offer; tier: number; lead: boolean }[] = [];
  for (const o of offers) {
    const t = tier(variants, o);
    if (t.tier > 0) scored.push({ o, ...t });
  }
  scored.sort(
    (a, b) =>
      b.tier - a.tier ||
      Number(b.lead) - Number(a.lead) ||
      (a.o.unitPrice ?? Infinity) - (b.o.unitPrice ?? Infinity) ||
      a.o.price - b.o.price,
  );
  return scored.map((s) => s.o);
}

/** Distância de edição (Levenshtein), parando cedo acima de `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Palavras dos folhetos (forma normalizada → forma para mostrar, com acentos) e frequência. */
function vocabulary(offers: readonly Offer[]): Map<string, { show: string; n: number }> {
  const vocab = new Map<string, { show: string; n: number }>();
  for (const o of offers) {
    for (const raw of `${o.name} ${o.brand ?? ''}`.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
      const w = normalize(raw);
      if (w.length < 3 || /\d/.test(w)) continue;
      const s = stem(w);
      const e = vocab.get(s);
      if (e) e.n++;
      else vocab.set(s, { show: raw, n: 1 });
    }
  }
  return vocab;
}

/** Corrige palavras com 4+ letras que não existem nos folhetos (1 erro até 5 letras, 2 a partir de 6). */
function correct(words: readonly string[], offers: readonly Offer[]): { words: string[]; show: string } | null {
  const vocab = vocabulary(offers);
  const keys = [...vocab.keys()];
  let changed = false;
  const fixed: string[] = [];
  const show: string[] = [];
  for (const w of words) {
    const known = keys.some((k) => k.startsWith(w));
    if (known || w.length < 4) {
      fixed.push(w);
      show.push(vocab.get(w)?.show ?? w);
      continue;
    }
    const max = w.length >= 6 ? 2 : 1;
    let best: { k: string; d: number; n: number } | null = null;
    for (const k of keys) {
      const d = editDistance(w, k, max);
      if (d <= max && (!best || d < best.d || (d === best.d && vocab.get(k)!.n > best.n))) best = { k, d, n: vocab.get(k)!.n };
    }
    if (!best) return null;
    changed = true;
    fixed.push(best.k);
    show.push(vocab.get(best.k)!.show);
  }
  return changed ? { words: fixed, show: show.join(' ') } : null;
}

export function searchOffers(query: string, offers: readonly Offer[], limit = 120): SearchOutcome {
  const words = queryWords(query);
  if (words.length === 0) return { offers: [], didYouMean: null };
  const found = rank(wordVariants(words), offers);
  if (found.length > 0) return { offers: found.slice(0, limit), didYouMean: null };
  const fix = correct(words, offers);
  if (!fix) return { offers: [], didYouMean: null };
  const again = rank(wordVariants(fix.words), offers);
  return again.length > 0 ? { offers: again.slice(0, limit), didYouMean: fix.show } : { offers: [], didYouMean: null };
}
