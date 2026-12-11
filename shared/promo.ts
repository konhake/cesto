import type { Offer, PromoMechanic } from './offer';
import { normalize } from './text';

export interface PriceOptions {
  /** Insígnias para as quais o utilizador tem cartão de cliente. */
  cards: ReadonlySet<string>;
  /** Contar descontos em vale/cartão como desconto imediato. */
  countVouchers: boolean;
}

export interface QuantityCost {
  /** Quantas embalagens se compram (pode ser > pedido, se as extra forem grátis). */
  units: number;
  total: number;
  /** Explicação curta, ex.: "Leve 3 pague 2: leva 3 pelo preço de 2". */
  note: string | null;
  /** Desconto em vale/cartão a receber depois (€), informativo. */
  voucherBack: number;
}

/** Preço de prateleira por unidade, considerando se o utilizador tem o cartão. Null se a oferta não se aplica. */
export function shelfPrice(o: Offer, opts: PriceOptions): number | null {
  if (o.requiresLoyaltyCard && !opts.cards.has(o.storeId)) {
    return o.priceNoCard ?? null;
  }
  return o.price;
}

/**
 * Custo de comprar `wanted` embalagens desta oferta, aplicando a mecânica de promoção.
 * Para "leve X pague Y", se completar o grupo não custar mais, leva as unidades grátis.
 */
export function costForQuantity(o: Offer, wanted: number, opts: PriceOptions): QuantityCost | null {
  const p = shelfPrice(o, opts);
  if (p == null || wanted <= 0) return null;
  const promo = o.promo;
  const voucherPerUnit = promo?.type === 'voucher' ? promo.value : 0;
  const voucherBack = round(voucherPerUnit * wanted);
  const base = (units: number, total: number, note: string | null = null): QuantityCost => ({
    units,
    total: round(total - (opts.countVouchers ? voucherPerUnit * units : 0)),
    note,
    voucherBack: round(voucherPerUnit * units),
  });

  if (!promo || promo.type === 'percent' || promo.type === 'other') return base(wanted, p * wanted);

  if (promo.type === 'voucher') {
    const note = opts.countVouchers
      ? `Conta ${eur(voucherBack)} em vale como desconto`
      : `Recebe ${eur(voucherBack)} em vale (não descontado)`;
    return base(wanted, p * wanted, note);
  }

  if (promo.type === 'multibuy') {
    const { buy, pay } = promo;
    const cost = (k: number) => (Math.floor(k / buy) * pay + (k % buy)) * p;
    const exact = cost(wanted);
    const rounded = Math.ceil(wanted / buy) * buy;
    const roundedCost = cost(rounded);
    if (rounded > wanted && roundedCost <= exact + 1e-9) {
      return base(rounded, roundedCost, `Leve ${buy} pague ${pay}: leva ${rounded} pelo preço de ${Math.floor(rounded / buy) * pay}`);
    }
    if (wanted >= buy) return base(wanted, exact, `Leve ${buy} pague ${pay} aplicado`);
    return base(wanted, exact, `Leve ${buy} pague ${pay} só a partir de ${buy}`);
  }

  // nthPercent: cada n-ésima unidade com value% de desconto
  const { n, value } = promo;
  const discounted = Math.floor(wanted / n);
  const total = p * wanted - discounted * p * (value / 100);
  let note: string | null;
  if (discounted > 0) note = `${n}.ª unidade a -${value}% aplicada`;
  else if (wanted === n - 1) note = `Com mais 1 unidade, a ${n}.ª fica a -${value}%`;
  else note = `${n}.ª unidade a -${value}% (não chega à quantidade)`;
  return base(wanted, total, note);
}

/** Interpreta texto de selos de promoção em PT. */
export function parsePromoText(text: string | null | undefined): PromoMechanic | null {
  if (!text) return null;
  const s = normalize(text.replace(/\+/g, ' mais '));
  let m = /leve\s*(\d+)\s*pague\s*(\d+)/.exec(s);
  if (m) {
    const buy = +m[1]!;
    const pay = +m[2]!;
    if (buy > pay && pay > 0) return { type: 'multibuy', buy, pay };
  }
  m = /(\d+)\s*mais\s*(\d+)\s*(gratis|oferta)/.exec(s);
  if (m) {
    const pay = +m[1]!;
    const free = +m[2]!;
    if (pay > 0 && free > 0) return { type: 'multibuy', buy: pay + free, pay };
  }
  m = /(\d)\s*(a|o)?\s*\.?\s*(unidade|un|emb|embalagem)?\s*(a|com)?\s*-?\s*(\d{1,3})\s*%/.exec(s);
  if (m && /(2|3)\s*(a|o)?\s*\.?\s*(unidade|un|emb)/.test(s)) {
    const n = +m[1]!;
    const value = +m[5]!;
    if (n >= 2 && value > 0 && value <= 100) return { type: 'nthPercent', n, value };
  }
  if (/(cartao|vale|saldo|acumula|desconto em cartao)/.test(s)) {
    const pct = /(\d{1,3})\s*%/.exec(s);
    // valor em % é convertido pelo scraper (precisa do preço); aqui só % não chega
    if (pct) return { type: 'other', text: text.trim() };
  }
  m = /-?\s*(\d{1,2})\s*%/.exec(s);
  if (m) return { type: 'percent', value: +m[1]! };
  return { type: 'other', text: text.trim() };
}

export function round(n: number): number {
  return Math.round(n * 100) / 100;
}

const EUR = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
export function eur(n: number): string {
  return EUR.format(n);
}
