/** Modelo normalizado partilhado entre o scraper e a app. */

export type Unit = 'g' | 'kg' | 'ml' | 'l' | 'un';

export type PromoMechanic =
  | { type: 'percent'; value: number }
  | { type: 'multibuy'; buy: number; pay: number } // leve 3 pague 2
  | { type: 'nthPercent'; n: number; value: number } // 2.ª unidade a 50%
  | { type: 'voucher'; value: number } // € devolvidos em cartão/vale por unidade (não entra no preço de prateleira)
  | { type: 'other'; text: string };

export interface Offer {
  id: string; // estável: hash(loja+nome+quantidade+validade)
  storeId: string;
  name: string;
  brand: string | null;
  isStoreBrand: boolean;
  category: CategoryId;
  quantityValue: number | null;
  unit: Unit | null;
  price: number; // preço a pagar por 1 unidade/embalagem
  priceBefore: number | null;
  /** Preço para quem não tem cartão, quando `price` exige cartão de cliente. */
  priceNoCard: number | null;
  unitPrice: number | null; // €/kg, €/l ou €/un
  promo: PromoMechanic | null;
  requiresLoyaltyCard: boolean;
  validFrom: string; // ISO (yyyy-mm-dd)
  validTo: string; // ISO (yyyy-mm-dd)
  imageUrl: string | null;
  sourceUrl: string;
  ean: string | null;
}

export interface StoreFile {
  storeId: string;
  name: string;
  updatedAt: string; // ISO datetime
  offers: Offer[];
}

export type SourceStatus = 'ok' | 'desatualizada' | 'indisponivel';

export interface StoreIndexEntry {
  id: string;
  name: string;
  /** Data da última recolha com sucesso (ISO), ou null se nunca houve. */
  updatedAt: string | null;
  /** Última tentativa (ISO), com ou sem sucesso. */
  lastAttemptAt: string | null;
  lastError: string | null;
  status: SourceStatus;
  offerCount: number;
  validFrom: string | null;
  validTo: string | null;
  file: string | null; // ex.: "aldi.json"
  cardName: string | null; // ex.: "Lidl Plus"
  note?: string;
}

export interface DataIndex {
  generatedAt: string;
  stores: StoreIndexEntry[];
}

export const CATEGORIES = [
  { id: 'frutas-legumes', label: 'Fruta e legumes' },
  { id: 'talho', label: 'Talho' },
  { id: 'peixaria', label: 'Peixaria' },
  { id: 'charcutaria-queijos', label: 'Charcutaria e queijos' },
  { id: 'laticinios-ovos', label: 'Laticínios e ovos' },
  { id: 'padaria', label: 'Padaria e pastelaria' },
  { id: 'mercearia', label: 'Mercearia' },
  { id: 'congelados', label: 'Congelados' },
  { id: 'refeicoes', label: 'Refeições prontas' },
  { id: 'doces-snacks', label: 'Doces e snacks' },
  { id: 'bebidas', label: 'Bebidas' },
  { id: 'garrafeira', label: 'Garrafeira' },
  { id: 'limpeza', label: 'Limpeza' },
  { id: 'higiene-beleza', label: 'Higiene e beleza' },
  { id: 'bebe', label: 'Bebé' },
  { id: 'animais', label: 'Animais' },
  { id: 'casa-lazer', label: 'Casa e lazer' },
  { id: 'outros', label: 'Outros' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];

export function categoryLabel(id: string): string {
  return CATEGORIES.find((c) => c.id === id)?.label ?? 'Outros';
}
