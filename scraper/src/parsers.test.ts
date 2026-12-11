import { describe, expect, it } from 'vitest';
import { buildOffer, parsePrice, parsePtDateRange } from './build-offer';
import { isAllowed, parseRobots } from './http';
import { aldiCategory } from './stores/aldi';
import { parsePromoBadge } from './stores/auchan';
import { pickFlyers as pickContinente } from './stores/continente';
import { parseLidlDates } from './stores/lidl';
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
