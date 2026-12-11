import type { StoreScraper } from '../build-offer';
import { aldi } from './aldi';
import { lidl } from './lidl';
import { auchan } from './auchan';
import { continente } from './continente';
import { pingodoce } from './pingodoce';

export const scrapers: StoreScraper[] = [aldi, lidl, auchan, continente, pingodoce];

/** Insígnias estudadas mas sem fonte utilizável (ver docs/viabilidade-fontes.md). */
export const unavailableStores: Array<{ id: string; name: string; note: string }> = [
  { id: 'intermarche', name: 'Intermarché', note: 'O site bloqueia acessos automáticos (captcha).' },
  { id: 'elcorteingles', name: 'El Corte Inglés', note: 'O site bloqueia acessos automáticos.' },
  { id: 'eleclerc', name: 'E.Leclerc', note: 'Folhetos só em imagem, diferentes por loja.' },
  { id: 'minipreco', name: 'Minipreço', note: 'O site já não existe.' },
  { id: 'mercadona', name: 'Mercadona', note: 'Não faz folhetos nem promoções.' },
];
