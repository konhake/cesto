import type { CategoryId } from './offer';
import { normalize } from './text';

/**
 * Regras por palavra-chave (texto já normalizado, sem acentos).
 * A ordem importa: a primeira regra que acerta ganha.
 */
const RULES: Array<[CategoryId, RegExp]> = [
  ['animais', /\b(cao|caes|gato|gatos|animais|animal|pet|racao|areia para gato|petisco para|whiskas|friskies|pedigree|felix|purina|activpet)\b/],
  ['bebe', /\b(bebe|bebes|fralda|fraldas|toalhitas|papa infantil|leite infantil|puericultura|dodot|chicco|nenuco)\b/],
  ['limpeza', /\b(detergente|lixivia|amaciador|limpa|limpeza|lava loica|lava tudo|desengordurante|esfregao|guardanapo|guardanapos|papel de cozinha|papel higienico|rolo de cozinha|sacos do lixo|sanitario|ambientador|skip|fairy|sonasol|presto|domestos|finish|tira nodoas|wc|pastilhas maquina|lava roupa|roupa maquina)\b/],
  ['higiene-beleza', /\b(champo|shampoo|gel de banho|gel duche|sabonete|desodorizante|pasta de dentes|dentifrico|escova de dentes|creme|hidratante|maquilhagem|perfume|colonia|lamina|laminas|gillette|pensos|tampoes|cotonetes|higiene|beleza|cosmetica|protetor solar|verniz|colgate|nivea|dove|garnier|elixir)\b/],
  ['garrafeira', /\b(tinto|rose|arinto|chardonnay|touriga|alvarinho|loureiro|syrah|aragonez|reg|doc|vinho|vinhos|espumante|champanhe|champagne|whisky|whiskey|vodka|gin|rum|licor|aguardente|porto|moscatel|cerveja|cervejas|sidra|garrafeira|tinto|verde branco|douro|alentejo doc|reserva tinto)\b/],
  ['bebidas', /\b(agua|aguas|sumo|sumos|nectar|refrigerante|refrigerantes|cola|ice tea|limonada|bebida|bebidas|smoothie|kombucha|tonica|7up|pepsi|sumol|compal|guarana|isotonica|energetica)\b/],
  ['congelados', /\b(congelad[oa]s?|ultracongelad[oa]s?|cong|gelado|gelados|pizza|pizzas|douradinhos|batata palito|batata frita congelada|legumes congelados|lasanha congelada)\b/],
  ['peixaria', /\b(peixe|peixes|peixaria|bacalhau|salmao|pescada|dourada|robalo|atum fresco|sardinha|sardinhas|carapau|polvo|lulas?|choco|camarao|gambas?|ameijoa|ameijoas|mexilhao|marisco|tamboril|garoupa|perca|pangasius|sapateira|filetes|cavala|lombos de bacalhau|caprichos do mar|delicias do mar|surimi)\b/],
  ['talho', /\b(talho|carne|carnes|bovino|novilho|vitela|vaca|porco|suino|frango|peru|pato|borrego|cabrito|coelho|bife|bifes|febras|entrecosto|costeleta|costeletas|lombo|picanha|maminha|vazia|acem|hamburguer|hamburgueres|almondegas|carne picada|peito de frango|asas de frango|coxas|perna de|rolo de carne|cachaco|secretos|plumas|bochechas|lagarto)\b/],
  ['charcutaria-queijos', /\b(queijo|queijos|fiambre|presunto|chourico|chourica|salsichas?|paio|paiola|mortadela|bacon|toucinho|alheira|farinheira|morcela|salpicao|charcutaria|mozzarella|flamengo|parmesao|brie|camembert|roquefort|requeijao|queijo fresco|enchidos|pate|salame|serrano)\b/],
  ['laticinios-ovos', /\b(leite|iogurte|iogurtes|natas|manteiga|margarina|ovos?|kefir|actimel|danone|bebida vegetal|bebida de aveia|bebida de soja|leite achocolatado|skyr|queijo quark|pudim|mousse|sobremesa lactea|laticinios|mimosa|gresso|nestle natural)\b/],
  ['padaria', /\b(pao|paes|carcaca|baguete|broa|bola de|croissant|croissants|bolo|bolos|bolo rei|bolo-rei|bolo rainha|pastelaria|padaria|tosta|tostas|chapata|tarte|tartes|pastel de nata|pasteis|queque|queques|brioche|panetone|panettone|tortilha de trigo|wrap|wraps)\b/],
  ['refeicoes', /\b(refeicao|refeicoes|pronto a comer|take away|sopa|sopas|salada pronta|lasanha|empada|empadas|empanada|empanadas|quiche|bacalhau com natas|arroz de pato|prato pronto|sushi|sandes|sanduiche|wrap pronto|gazpacho)\b/],
  ['doces-snacks', /\b(chocolate|chocolates|bombons?|bolachas?|biscoitos?|cereais|granola|muesli|batatas fritas|aperitivos|snacks?|frutos secos|amendoins|amendoas|nozes|cajus|pistachios|pipocas|gomas|rebucados|caramelos|doce de|compota|mel|nutella|barra de cereais|wafer|marshmallow|turron|torrao|azevias|sonhos|filhoses|frutos do mar)\b/],
  ['frutas-legumes', /\b(fruta|frutas|legumes?|hortalicas?|alface|tomate|tomates|cebola|cebolas|alho|alhos|batata|batatas|batata doce|cenoura|cenouras|couve|couves|brocolos|espinafres|pepino|curgete|beringela|pimento|pimentos|abobora|nabo|nabica|grelos|cogumelos|laranja|laranjas|tangerina|tangerinas|clementinas?|mandarinas?|limao|limoes|maca|macas|pera|peras|banana|bananas|uva|uvas|kiwi|kiwis|manga|mangas|ananas|abacaxi|melao|melancia|morango|morangos|mirtilos|framboesas|amora|amoras|abacate|romas?|diospiro|diospiros|figos?|ameixa|ameixas|pessego|pessegos|cerejas|salsa|coentros|ervas aromaticas|rucula|agriao|alho frances|beterraba|espargos|feijao verde)\b/],
  ['mercearia', /\b(arroz|massa|massas|esparguete|lasanha seca|farinha|acucar|sal|azeite|oleo|vinagre|cafe|cha|cevada|achocolatado|cacau|conserva|conservas|atum|sardinhas em|feijao|grao|lentilhas|ervilhas|milho|polpa de tomate|ketchup|maionese|mostarda|molho|molhos|caldo|caldos|especiarias|pimenta|oregaos|tostas|cuscuz|quinoa|aveia|flocos|puré|pure|bolacha de agua|tremocos|azeitonas|capsulas|delta|nescafe|buondi|sical|mercearia|cereais|marmelada)\b/],
  ['casa-lazer', /\b(brinquedo|brinquedos|jogo|jogos|lego|boneca|roupa|camisola|pijama|meias|sapatos|chinelos|toalha|toalhas|lencois|edredao|almofada|tacho|panela|frigideira|faqueiro|loica|copos|decoracao|natal decoracao|arvore de natal|luzes|vela|velas|ferramenta|ferramentas|berbequim|aspirador|maquina de|televisor|smartphone|tablet|portatil|auscultadores|coluna|eletrodomestico|bicicleta|jardim|vaso|vasos|planta|plantas|orquidea|flores|pilhas|lampada|livro|livros|papelaria|mochila|cabaz|cabazes)\b/],
];

/** Mapeamento de caminhos de categoria das lojas (já normalizados) para as nossas categorias. */
const PATH_RULES: Array<[CategoryId, RegExp]> = [
  ['animais', /animais/],
  ['bebe', /\bbebe\b|puericultura/],
  ['limpeza', /limpeza|detergentes|cuidado do lar|casa e limpeza|drogaria/],
  ['higiene-beleza', /higiene|beleza|perfumaria|cosmetica|cuidado pessoal/],
  ['garrafeira', /garrafeira|vinhos|cervejas|espirituosas|bebidas alcoolicas/],
  ['bebidas', /bebidas|aguas|sumos|refrigerantes/],
  ['congelados', /congelados/],
  ['peixaria', /peixaria|peixe|marisco|bacalhau|seafood|fish/],
  ['talho', /talho|\bcarne|meat|aves/],
  ['charcutaria-queijos', /charcutaria|queijos|cheese|sausage|cold cuts/],
  ['laticinios-ovos', /laticinios|lacteos|iogurtes|leite|ovos|natas|manteiga|dairy|eggs/],
  ['padaria', /padaria|pastelaria|bakery|bake off|pao/],
  ['refeicoes', /refeicoes|take away|pronto a comer|prontos? a|comida fresca|ready meals|convenience/],
  ['doces-snacks', /doces|snacks|chocolates|bolachas|guloseimas|aperitivos|frutos secos|sweets|cereais e bolachas|confectionery/],
  ['frutas-legumes', /frutas|legumes|fruta|hortalicas|fruits|vegetables/],
  ['mercearia', /mercearia|conservas|azeite|arroz|massas|cafe|cha|molhos|temperos|pequeno almoco|grocery|food cupboard|cereais/],
  ['casa-lazer', /eletrodomesticos|tecnologia|brinquedos|textil|bazar|casa|jardim|bricolage|desporto|lazer|decoracao|papelaria|moda|non food|nonfood/],
];

/**
 * Classifica um produto. `storePath` = caminho/categorias da loja (se houver),
 * que tem prioridade sobre o nome.
 */
export function categorize(name: string, storePath?: string | null): CategoryId {
  const n = normalize(name);
  // Algumas palavras do nome são decisivas mesmo quando a loja tem categoria
  if (/\b(congelad[oa]s?|ultracongelad[oa]s?)\b/.test(n)) return 'congelados';
  if (storePath) {
    const p = normalize(storePath.replace(/[/>|_-]+/g, ' '));
    for (const [id, re] of PATH_RULES) if (re.test(p)) return id;
  }
  for (const [id, re] of RULES) if (re.test(n)) return id;
  return 'outros';
}
