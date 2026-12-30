# Tokens de design ("vidro" sem blur)

Estão em `src/styles.scss`: valores claros em `:root` e escuros em `:root.ion-palette-dark`. O efeito de vidro é simulado só com CSS leve: `rgba`, gradientes estáticos e uma sombra curta. Não se usa `backdrop-filter`, `filter: blur()`, `will-change` nem `mix-blend-mode` (davam ecrãs pretos no Android WebView).

## Tokens

| Token | Para quê |
|---|---|
| `--cesto-page-bg` | Fundo de página: 3 `radial-gradient` estáticos (menta, azul-acinzentado, areia). No escuro, os mesmos tons mais profundos. |
| `--glass-bg` | Fundo dos cartões: gradiente linear de 135° com 64–80% de opacidade. |
| `--glass-bar-bg` | Barra de topo e barra de separadores (90–95%). |
| `--glass-sticky-bg` | Resumo fixo do Cesto, quase opaco, para se ler bem o que passa por baixo. |
| `--glass-chip-bg` | Chips e barra de pesquisa. |
| `--glass-border` | Borda de 1 px translúcida. |
| `--glass-edge` | Contorno muito suave, para o cartão se ver sobre fundos claros. |
| `--glass-highlight` | Realce interior no topo (`inset 0 1px 0`). |
| `--glass-shadow` | Uma sombra curta: `0 6px 18px` com 10% de opacidade (35% no escuro). |
| `--glass-radius` | Cantos dos cartões (22 px). |
| `--glass-sep` | Separadores entre linhas e fundos neutros (pílulas). |
| `--glass-accent-soft` | Acento suave: pílula do separador ativo, iniciais das lojas. |
| `--offer-card-h` | Altura única dos cartões de produto nas Ofertas (22,5rem = 360 px com letra normal). Em `rem`, para crescer com o tamanho de letra do sistema. |
| `--offer-thumb` | Imagem ou inicial do cartão de produto (56 px). |
| `--section-gap` | Espaço entre secções das Ofertas (18 px). |

## Classes

| Classe | Para quê |
|---|---|
| `.glass-card` | Cartão de vidro. Dentro dele, `ion-list` e `ion-item` ficam transparentes. |
| `.glass-chip` | Chip de vidro. Os `ion-chip` usam-no por defeito. |
| `.glass-bar` | Barra de vidro. O `ion-toolbar` do cabeçalho usa-a por defeito. |
| `.glass-sticky` | Fixo no topo da lista, com `--glass-sticky-bg`. |
| `.glass-list` | Lista de definições (Conta, Família) em cartão. |
| `.sk-offer` | Cartão de oferta "fantasma" enquanto os folhetos carregam, com a mesma altura do real. |
| `.dots` | Carregamento curto (3 pontinhos). Só usa `transform` e `opacity`. |

O fundo `--cesto-page-bg` é pintado em `.ion-page`, e o `ion-content` fica transparente. O ecrã de loading em `src/index.html` repete os mesmos gradientes, porque tem de aparecer antes de o CSS da app carregar.

## Contraste

O teste `e2e/glass.mjs` esconde o texto e mede o fundo real por baixo, píxel a píxel. O pior caso medido foi de 5,6:1 no claro e 6,5:1 no escuro, acima do mínimo AA de 4,5:1.

## Cartão de produto (Ofertas)

`app-group-card` tem sempre a altura `--offer-card-h` e zonas de altura fixa, por esta ordem:
1. **Topo:** imagem/inicial (`--offer-thumb`), nome com 2 linhas reservadas (reticências), preço à direita sem cortes, e a quantidade numa linha.
2. **Resposta:** "Mais barato no …" numa linha com reticências. Nas ofertas de uma só loja, o preço por kg/l.
3. **Etiquetas:** numa só linha, no máximo 2 e "+N".
4. **Comparação:** 3 linhas reservadas, ou "Só no …" na primeira.
5. **Rodapé:** validade e "Ver outras opções (N)", encostado ao fundo (`margin-top: auto`), com o botão por baixo.

Não há JS a medir alturas. O teste `npm run e2e:cartoes` falha se dois cartões diferirem mais de 1 px.

## Movimento

Tokens em `src/styles.scss` (`:root`). Só `transform` e `opacity`. Nada de `will-change` nem blur.

| Token | Valor | Uso |
|---|---|---|
| `--ease-spring` | `cubic-bezier(0.22,1,0.36,1)`; com `linear()` quando o browser suporta | entradas, navegação, pop |
| `--ease-out` | `cubic-bezier(0.2,0,0,1)` | saídas, cliques |
| `--dur-fast` | 140 ms | toque, saídas curtas |
| `--dur-base` | 240 ms | navegação, swap de números |
| `--dur-slow` | 360 ms | entradas em lista |
| `--press-scale` | 0.97 | `:active` em botões, chips, segmentos, separadores, `.press` |

- Classes: `.fade-in`, `.swap` (troca de número, usar com `@for (v of [x]; track v)`), `.pop` (0.8 → 1.1 → 1), `.stagger` (35 ms por filho, até 8, só no 1.º render).
- Navegação: `src/app/core/motion.ts` (entra 24 px + fade; sai fade + scale .98). Separadores: crossfade.
- Movimento reduzido: só fades; durações 120 ms/160 ms; sem escala ao premir.
- Toasts (`ToastService`, `app-toast-host`): no topo, abaixo da safe-area. Entram com `translateY(-16px)` + opacity em 220 ms e saem em 160 ms. Um de cada vez.

## Dropdowns (`ion-select.cesto-select`)

Todos os selects usam a classe `cesto-select` (em `src/styles.scss`) com `toggleIcon="chevron-down-outline"` e `justify="space-between"`.
- Tokens: `--select-radius: 12px`, `--select-border` (= `--cesto-line`), `--select-bg` (= `--glass-chip-bg`), `--select-icon: 16px`, `--select-pad-end: 14px`, `--select-caption: 0.72rem`.
- O chevron fica centrado na linha do valor (±1 px), a 14 px da borda, e roda 180° ao abrir (só `transform`; sem transição com movimento reduzido).
- Com legenda: `data-caption="Distrito"` + `aria-label`. Não usar `labelPlacement="stacked"`, porque centra o ícone na caixa toda.
- Estados: foco ou aberto com borda primária e anel `--glass-accent-soft`; desativado a 50 %; inválido com borda `danger`.
- Teste: `npm run e2e:dropdowns`.

## Loading e esperas

- Arranque (`src/index.html` + `public/arranque.js`; o tema e o registo de erros estão em `public/arranque-tema.js`): cesto que enche. A app chama `window.cestoProgresso(0..1)` e, no fim, `window.cestoPronto()`. Cai um item por cada passo (180 ms entre eles; 110 ms no fim). Fica visível pelo menos 900 ms. Depois de o Angular arrancar, espera no máximo 3 s. Se aos 8 s o Angular não tiver arrancado, mostra o ecrã de falha.
- Desempenho do arranque (medido num Galaxy S8; ver `e2e/loading-ref.mjs`). As regras:
  - Camadas em HTML: `.fundo`, `.cena` (abana), `svg.tras`, 5 × `.it > .ib > svg` (cai / respira) e `svg.frente`. Só se animam `transform` e `opacity` nos wrappers HTML, nunca nós dentro de um SVG. Assim tudo corre no compositor.
  - Frases empilhadas (`.frase.f1/f2/f3`) com animações CSS de `opacity`. O JS só muda `ativa` e `aria-hidden`, para os leitores de ecrã.
  - O calendário de `arranque.js` vai por eventos, com `setTimeout`, numa grelha de 30 ms. Não há `setInterval`.
  - `html.a-carregar` esconde a `app-root` (`visibility: hidden`) enquanto o loading a tapa. Sem isto, o Chrome refaz as camadas da página por baixo em cada frame.
  - Saída:
    1. Espera que o cesto pare (última queda + 740 ms).
    2. Mostra a app por baixo (no S8, a primeira rasterização chega a 1 s de GPU).
    3. Começa o fade quando houver 5 frames seguidos a tempo (no máximo 2 s).
    4. Remove o loading no `transitionend`.
  - O failsafe dos 8 s sai logo, sem esperas.
  - Do lado da app:
    - `cleanOffers` prepara chaves e nomes (`warmOffer`) em fatias de ~12 ms.
    - As Ofertas desenham uma secção e as outras depois de `cesto-arranque-fora`.
    - O pré-carregamento das páginas (`core/preload.ts`) só começa depois de o loading sair, uma página de cada vez.
  - Qualquer mudança visual ao loading: correr `node e2e/loading-ref.mjs comparar`, com limite de 0,5 % de píxeis. Para aceitar um desenho novo, usar `gravar`.
- Splash nativo: o cesto vazio, à mesma escala. `res/drawable/cesto_splash_icon.xml` para Android 12+; os `splash.png` gera-os `node scripts/splash.mjs`. As cores estão em `values*/cesto_splash.xml`.
- Esperas curtas em botões: `<app-mini-cesto slot="start" />` (usa `currentColor`).
- Listas a carregar: skeletons (`.skeleton`, `.sk-*`).

## Combustível

- `--fuel-row-h: 5.5rem`: altura fixa das linhas de posto, todas iguais.

### Editar `public/data/fuel/partnerships.json` à mão
1. Copia uma entrada e muda `id`, `supermarket`, `fuelBrand`, `kind` (`per_liter` €/L, `percent` ou `balance` em saldo), `value` e `conditions`.
2. Põe sempre `sourceUrl` (página oficial, https) e `verifiedAt` com a data de hoje (`AAAA-MM-DD`). Usa `validTo` se a campanha tiver fim.
3. Corre `npm run test:logic`: o teste valida o ficheiro. Depois faz commit e push.
