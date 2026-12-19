import { describe, expect, it } from 'vitest';
import { buildOffer, parsePrice, parsePtDateRange } from './build-offer';
import { isAllowed, parseRobots } from './http';
import { aldiCategory } from './stores/aldi';
import { parsePromoBadge } from './stores/auchan';
import { pickFlyers as pickContinente, planFetch, type ContinenteProduct, type SavedProduct } from './stores/continente';
import { parseLidlDates, pdfProductToOffer } from './stores/lidl';
import { pageDates, parseLidlPage, type PdfItem } from './stores/lidl-pdf';
import { pickFlyers as pickPingoDoce } from './stores/pingodoce';

describe('robots.txt', () => {
  const rules = parseRobots(`
User-agent: *
Disallow: /pesquisa
Disallow: /*?start=
Disallow: /*prefn1*
Allow: /pesquisa/ok

User-agent: GPTBot
Disallow:
`);
  it('aplica Disallow/Allow com wildcards', () => {
    expect(isAllowed(rules, '/produto/x-123.html')).toBe(true);
    expect(isAllowed(rules, '/pesquisa?q=leite')).toBe(false);
    expect(isAllowed(rules, '/pesquisa/ok')).toBe(true);
    expect(isAllowed(rules, '/cat/?start=24')).toBe(false);
    expect(isAllowed(rules, '/Search-UpdateGrid?cgid=1&start=0&sz=100')).toBe(true);
    expect(isAllowed(rules, '/Search-UpdateGrid?cgid=1&prefn1=x')).toBe(false);
  });
  it('Disallow: / bloqueia tudo', () => {
    expect(isAllowed(parseRobots('User-agent: *\nDisallow: /'), '/qualquer')).toBe(false);
  });
});

describe('datas', () => {
  const ref = new Date(2026, 11, 11);
  it('"De 8 a 14 de dezembro"', () => {
    expect(parsePtDateRange('De  8 a 14 de dezembro, descubra…', ref)).toEqual({ from: '2026-12-08', to: '2026-12-14' });
  });
  it('"10 a 16 Dezembro de 2026" (Auchan)', () => {
    expect(parsePtDateRange('10 a 16 Dezembro de 2026', ref)).toEqual({ from: '2026-12-10', to: '2026-12-16' });
  });
  it('atravessa o ano', () => {
    expect(parsePtDateRange('de 28 de dezembro a 3 de janeiro', ref)).toEqual({ from: '2026-12-28', to: '2027-01-03' });
  });
  it('Lidl', () => {
    expect(parseLidlDates('Disponível na loja 07.12. - 13.12.', ref)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(parseLidlDates('Disponível na loja de 14.12. a 20.12.', ref)).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    expect(parseLidlDates(undefined, ref)).toBeNull();
  });
});

describe('preços e selos', () => {
  it('parsePrice', () => {
    expect(parsePrice('13,09&euro;')).toBe(13.09);
    expect(parsePrice('PVPR: 1,49 €')).toBe(1.49);
    expect(parsePrice('2.29')).toBe(2.29);
    expect(parsePrice('19 ,49€/kg')).toBe(19.49);
    expect(parsePrice('1.299,00 €')).toBe(1299);
    expect(parsePrice('')).toBeNull();
  });
  it('selo da Auchan "-50% no carrinho" do clube = desconto com cartão', () => {
    const html = '<div class="auc-promo--comarch__label"><span class="null auc-icon--club-promo"></span><span>-50% NO CARRINHO</span></div>';
    expect(parsePromoBadge(html)).toEqual({ mechanic: null, clubPercent: 50 });
    expect(parsePromoBadge('<span>Leve 3 Pague 2</span>').mechanic).toEqual({ type: 'multibuy', buy: 3, pay: 2 });
    expect(parsePromoBadge('<div>\n</div>')).toEqual({ mechanic: null, clubPercent: null });
  });
  it('categorias Aldi', () => {
    expect(aldiCategory('06_fresh-meat-fish/06-62_fresh-meat')).toBe('talho');
    expect(aldiCategory('04_dairy/04-84_cheese-cheese-alternatives')).toBe('charcutaria-queijos');
    expect(aldiCategory('16_household/16-85_pet-food')).toBe('animais');
  });
});

describe('escolha de folhetos', () => {
  it('Continente: semanal e fim de semana do continente, sem Madeira/Açores/Bom Dia', () => {
    const html = ['semanal-50-te12', 'semanal-50-mad-aq66', 'semanal-50-cbd-er56', 'acores-gs5051', 'fim-de-semana-s50-pp99', 'natal-ceia-mm11']
      .map((s) => `href="https://folhetos.continente.pt/2026/12/${s}/"`)
      .join(' ');
    expect(pickContinente(html)).toEqual([
      'https://folhetos.continente.pt/2026/12/semanal-50-te12/',
      'https://folhetos.continente.pt/2026/12/fim-de-semana-s50-pp99/',
    ]);
  });
  it('Pingo Doce: lojas grandes + fim de semana, sem ilhas', () => {
    const html = [
      'https://folhetos.pingodoce.pt/2026/poupe-esta-semana/acores/S50/',
      'https://folhetos.pingodoce.pt/2026/poupe-esta-semana/continental-lojas-grandes/S50/',
      'https://folhetos.pingodoce.pt/2026/poupe-esta-semana/madeira/S50/',
      'https://folhetos.pingodoce.pt/2026/poupe-este-fim-de-semana/continental/S50-bomba/',
      'https://folhetos.pingodoce.pt/2026/tematico/brinquedos/S48-brinquedos/',
    ].map((u) => `href="${u}"`).join(' ');
    expect(pickPingoDoce(html).sort()).toEqual([
      'https://folhetos.pingodoce.pt/2026/poupe-esta-semana/continental-lojas-grandes/S50/',
      'https://folhetos.pingodoce.pt/2026/poupe-este-fim-de-semana/continental/S50-bomba/',
    ]);
  });
});

describe('buildOffer', () => {
  it('calcula quantidade, €/kg, % e id estável', () => {
    const raw = { storeId: 'x', name: 'Pizza Margarita 350g', price: 2.79, priceBefore: 3.49, validFrom: '2026-12-07', validTo: '2026-12-13', sourceUrl: 'https://x' };
    const a = buildOffer(raw)!;
    expect(a.quantityValue).toBe(350);
    expect(a.unit).toBe('g');
    expect(a.unitPrice).toBe(7.97);
    expect(a.promo).toEqual({ type: 'percent', value: 20 });
    expect(a.category).toBe('congelados');
    expect(buildOffer(raw)!.id).toBe(a.id);
    expect(buildOffer({ ...raw, validTo: '2026-12-20' })!.id).not.toBe(a.id);
  });
  it('rejeita preço zero', () => {
    expect(buildOffer({ storeId: 'x', name: 'x', price: 0, validFrom: 'a', validTo: 'b', sourceUrl: 'u' })).toBeNull();
  });
});

describe('Lidl: PDF do folheto', () => {
  const it_ = (x: number, y: number, size: number, str: string): PdfItem => ({ x, y, size, str });
  // Página fictícia com os dois layouts: preço à direita do nº e preço por baixo do bloco
  const page: PdfItem[] = [
    it_(88, 28, 20, 'A partir de seg. 7/12 a dom. 13/12'),
    // bloco 1: preço à direita, com Lidl Plus
    it_(17, 528, 10, 'Perna de Peru'),
    it_(17, 538, 10, 'Desossada'),
    it_(17, 548, 8, 'Vendido ao kg'),
    it_(17, 556, 6, 'nº5915819'),
    it_(146, 556, 45, '5.39'),
    it_(207, 533, 11, '5.99'),
    it_(148, 502, 6, 'Com Lidl Plus'),
    it_(148, 517, 17, '-10%'),
    // bloco 2: marca + preço por baixo
    it_(147, 264, 10, 'MARCA TESTE'),
    it_(147, 274, 10, 'Chocolate/'),
    it_(147, 284, 10, 'Bolachas'),
    it_(147, 293, 8, 'Emb. 60 g'),
    it_(147, 302, 8, '1 kg = 13.17'),
    it_(147, 311, 6, 'nº1021050'),
    it_(151, 330, 11, 'Promoção'),
    it_(206, 330, 11, '0.89'),
    it_(149, 369, 45, '0.79'),
  ];

  it('emparelha nº e preço nos dois layouts', () => {
    const ps = parseLidlPage(page);
    expect(ps).toHaveLength(2);
    const peru = ps.find((p) => p.nameLines[0] === 'Perna de Peru')!;
    expect(peru).toMatchObject({ price: 5.39, oldPrice: 5.99, discountPct: 10, lidlPlus: true, info: ['Vendido ao kg'] });
    const choc = ps.find((p) => p.nameLines[0] === 'MARCA TESTE')!;
    expect(choc).toMatchObject({ price: 0.79, oldPrice: 0.89, lidlPlus: false });
  });

  it('datas da página', () => {
    expect(pageDates(page, new Date(2026, 11, 10))).toEqual({ from: '2026-12-07', to: '2026-12-13' });
  });

  it('converte em oferta (marca, Lidl Plus, quantidade)', () => {
    const ctx = { validFrom: '2026-12-07', validTo: '2026-12-13', sourceUrl: 'https://exemplo.test' };
    const [peru, choc] = parseLidlPage(page).sort((a, b) => b.price - a.price);
    const o1 = pdfProductToOffer(peru!, ctx)!;
    expect(o1).toMatchObject({ name: 'Perna de Peru Desossada', brand: null, price: 5.39, priceNoCard: 5.99, requiresLoyaltyCard: true, quantityValue: 1, unit: 'kg' });
    const o2 = pdfProductToOffer(choc!, ctx)!;
    expect(o2).toMatchObject({ name: 'Chocolate/Bolachas', brand: 'Marca Teste', price: 0.79, priceBefore: 0.89, requiresLoyaltyCard: false, quantityValue: 60, unit: 'g' });
  });

  it('PVPR não conta como preço antes', () => {
    const ctx = { validFrom: '2026-12-07', validTo: '2026-12-13', sourceUrl: 'https://exemplo.test' };
    const p = { nameLines: ['MARCA', 'Bombons'], info: ['Emb. 319 g'], price: 9.99, oldPrice: 14.99, discountPct: 33, lidlPlus: false, pvpr: true, labels: [] };
    expect(pdfProductToOffer(p, ctx)).toMatchObject({ price: 9.99, priceBefore: null, promo: null });
  });
});

describe('Continente: reaproveitar produtos já lidos', () => {
  const SEM = 'https://folhetos.continente.pt/2026/12/semanal-50-te12/';
  const FDS = 'https://folhetos.continente.pt/2026/12/fim-de-semana-s50-pp99/';
  const NOVO = 'https://folhetos.continente.pt/2026/12/semanal-51-te12/';
  const prod = (validTo: string | null): ContinenteProduct => ({
    name: 'Arroz Agulha', brand: 'Marca Teste', ean: null, image: null, url: 'https://www.continente.pt/produto/x-1.html',
    price: 1.29, priceBefore: null, quantity: { value: 1, unit: 'kg' }, promo: null, voucherPercent: null, validTo, category: '',
  });
  const saved = (fetchedAt: string, flyers: string[], validTo: string | null = '2026-12-14'): SavedProduct => ({ fetchedAt, flyers, product: prod(validTo) });

  it('reaproveita no mesmo folheto e volta a ler o resto', () => {
    const current = new Map([
      ['1', [SEM]], // igual → reaproveita
      ['2', [SEM, FDS]], // passou a estar também no fim de semana → ler
      ['3', [SEM]], // nunca lido → ler
      ['4', [NOVO]], // folheto novo → ler
      ['5', [SEM]], // promoção acabou → ler
      ['6', [SEM]], // leitura antiga → ler
      ['7', [FDS, SEM]], // mesma lista noutra ordem → reaproveita
      ['8', [SEM]], // sem data de fim → reaproveita
    ]);
    const { reuse, fetch } = planFetch(current, {
      '1': saved('2026-12-09', [SEM]),
      '2': saved('2026-12-09', [SEM]),
      '4': saved('2026-12-09', [SEM]),
      '5': saved('2026-12-09', [SEM], '2026-12-11'),
      '6': saved('2026-12-01', [SEM]),
      '7': saved('2026-12-09', [FDS, SEM].sort()),
      '8': saved('2026-12-09', [SEM], null),
    }, '2026-12-12');
    expect([...reuse.keys()].sort()).toEqual(['1', '7', '8']);
    expect(fetch.sort()).toEqual(['2', '3', '4', '5', '6']);
  });

  it('sem memória lê tudo', () => {
    const { reuse, fetch } = planFetch(new Map([['1', [SEM]]]), {}, '2026-12-12');
    expect(reuse.size).toBe(0);
    expect(fetch).toEqual(['1']);
  });
});
