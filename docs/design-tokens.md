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
