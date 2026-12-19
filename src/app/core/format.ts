import type { Offer, Unit } from '../../../shared/offer';

const EUR = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

/** 1,29 € */
export function eur(n: number | null | undefined): string {
  return n == null ? '—' : EUR.format(n);
}

/** "2026-12-17" → "17/12" */
export function ddmm(iso: string | null | undefined): string {
  if (!iso) return '';
  const [, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}`;
}

/** Data e hora curtas: "11/12 às 21:30" */
export function ddmmHora(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} às ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function baseUnit(unit: Unit | null): 'kg' | 'l' | 'un' {
  if (unit === 'g' || unit === 'kg') return 'kg';
  if (unit === 'ml' || unit === 'l') return 'l';
  return 'un';
}

/** "500 g", "1,5 l", "6 un" */
export function qty(o: Pick<Offer, 'quantityValue' | 'unit'>): string {
  if (o.quantityValue == null || !o.unit) return '';
  let v = o.quantityValue;
  let u: string = o.unit;
  // 1000 g → 1 kg; 1500 ml → 1,5 L
  if ((u === 'g' || u === 'ml') && v >= 1000) {
    v = v / 1000;
    u = u === 'g' ? 'kg' : 'L';
  } else if (u === 'l') u = 'L';
  return `${String(Math.round(v * 1000) / 1000).replace('.', ',')} ${u}`;
}

/** "7,97 €/kg" */
export function unitPriceLabel(o: Pick<Offer, 'unitPrice' | 'unit'>): string {
  if (o.unitPrice == null || !o.unit) return '';
  return `${eur(o.unitPrice)}/${baseUnit(o.unit)}`;
}

export function discountPct(o: Pick<Offer, 'price' | 'priceBefore'>): number | null {
  if (!o.priceBefore || o.priceBefore <= o.price) return null;
  return Math.round((1 - o.price / o.priceBefore) * 100);
}

export function promoLabel(o: Offer): string | null {
  const p = o.promo;
  if (!p) return null;
  switch (p.type) {
    case 'multibuy':
      return `Leve ${p.buy}, pague ${p.pay}`;
    case 'nthPercent':
      return `${p.n}.ª unidade a -${p.value}%`;
    case 'voucher':
      return `${eur(p.value)} em vale`;
    case 'percent':
      return `-${p.value}%`;
    case 'other':
      return p.text;
  }
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
