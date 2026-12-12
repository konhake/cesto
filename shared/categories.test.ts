import { describe, expect, it } from 'vitest';
import { categorize } from './categories';

describe('categorize', () => {
  it.each([
    ['Bombons Praliné Avelã/Leite', 'doces-snacks'],
    ['Leite com Chocolate Milka 220ml', 'laticinios-ovos'],
    ['Leite de Coco Light 400ml', 'mercearia'],
    ['Pão de Leite 280g', 'padaria'],
    ['Lombos de Bacalhau Ultracongelado', 'congelados'],
    ['Lagosta Selvagem de Moçambique', 'peixaria'],
    ['Ginja de Óbidos', 'garrafeira'],
    ['Canja de Galinha', 'refeicoes'],
    ['Croquetes para Raças Pequenas', 'animais'],
    ['Aparafusadora Recarregável 4 V', 'casa-lazer'],
    ['Batatas Fritas Sabor a Pato e Laranja', 'doces-snacks'],
  ])('%s → %s', (name, cat) => {
    expect(categorize(name)).toBe(cat);
  });
});
