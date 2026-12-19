/**
 * Sinónimos e variantes de escrita para a pesquisa. Cada grupo lista formas equivalentes;
 * pesquisar qualquer uma encontra as outras. Escreve como se diz (com ou sem acentos,
 * singular): a normalização trata do resto. Para aumentar, acrescenta um grupo.
 */
export const SEARCH_SYNONYMS: readonly (readonly string[])[] = [
  ['biju', 'bijou'],
  ['pão de forma', 'pão sandwich', 'pão de sanduíche', 'pão de molde'],
  ['iogurte', 'iogurt', 'yogurt'],
  ['refrigerante', 'refresco'],
  ['papel higiénico', 'papel wc'],
  ['fiambre', 'presunto cozido'],
  ['queijo flamengo', 'queijo bola'],
  ['detergente da loiça', 'detergente loiça', 'lava loiça', 'lava-loiça'],
  ['esparguete', 'spaghetti'],
];
