# Viabilidade das fontes — folhetos de supermercados (PT)

Estudo feito a 11/12/2026, com `fetch` (Node) e Playwright (Chromium headless), User-Agent `CestoBot/0.1 (uso pessoal)`, 1 pedido/s.
Para cada site li o `robots.txt` e só usei caminhos permitidos. **Não li os termos de utilização ao detalhe.** Vale a pena passares os olhos antes de publicares os dados, mesmo sendo uso pessoal.

Números = o que saiu de facto nesta semana (S50, 07–14/12).

## Resumo

| Insígnia | Fonte recomendada | Formato | Produtos (S50) | Dificuldade | Fragilidade | Estado |
|---|---|---|---|---|---|---|
| **Aldi** | `aldi.pt/oportunidades-da-semana.html` | JSON embutido no HTML (Next.js) | 222 | 1 | 2 | ✅ Viável |
| **Auchan** | Categoria do folheto na loja online (`Search-UpdateGrid?cgid=FL…&start&sz`) | HTML (SFCC) com dados em atributos | 639 | 2 | 3 | ✅ Viável |
| **Lidl** | API interna de pesquisa `lidl.pt/q/api/search` | JSON | ~239 alimentares (308 no total) | 2 | 3 | ✅ Viável |
| **Continente** | Folheto iPaper (lista de produtos) + página de produto (preço real) | JSON + HTML | 1 949 | 3 | 3 | ✅ Viável (pesado na 1.ª corrida) |
| **Pingo Doce** | Folheto iPaper + página de produto (nome limpo, marca, imagem) | JSON + HTML | 1 729 | 3 | 3 | ✅ Viável (sem "preço antes") |
| Intermarché | — | Captcha DataDome, mesmo com browser normal | — | — | — | ⛔ Indisponível |
| El Corte Inglés | — | Akamai "Access Denied", mesmo com browser normal | — | — | — | ⛔ Indisponível |
| E.Leclerc | — | Flipbook Publuu (imagens, URLs assinados), folheto diferente por loja | — | 5 | 5 | ❌ Não viável sem OCR |
| Minipreço | — | `minipreco.pt` já não existe (DNS) | — | — | — | ❌ Já não existe como site |
| Mercadona | — | Não faz folhetos/promoções; `mercadona.pt` devolve erro a pedidos automáticos | — | — | — | ➖ Não aplicável |

**Recomendação:** avançar com **Aldi, Auchan, Lidl, Continente e Pingo Doce**, por esta ordem (da mais fácil para a mais trabalhosa). Cobrem os 5 maiores e dão dados estruturados sem OCR. As outras ficam marcadas como indisponíveis na app.

## Campos por insígnia

✅ = vem estruturado · ◐ = parcial / tem de ser deduzido · ✗ = não há

| Campo | Aldi | Auchan | Lidl | Continente | Pingo Doce |
|---|---|---|---|---|---|
| Nome | ✅ | ✅ (MAIÚSCULAS, com quantidade) | ✅ | ✅ | ✅ (iPaper abreviado; nome limpo na pág. produto) |
| Marca | ✅ ("Marca Exclusiva ALDI") | ✅ | ✅ | ✅ | ✅ (pág. produto) |
| Quantidade/peso | ✅ (`salesUnit`) | ◐ (no nome: "410G", "0.75L") | ✅ ("Emb. 500 g") | ✅ ("emb. 240 gr") | ✅ (no nome + pág. produto) |
| Preço | ✅ | ✅ | ✅ (168 de 239; os restantes vêm sem preço) | ✅ (pág. produto) | ✅ (iPaper; confirmado em 3 amostras) |
| Preço antes | ✅ (riscado) | ✅ (PVPR/riscado) | ✅ (73) | ✅ (PVPR/riscado) | ✗ (não encontrado) |
| Tipo de promoção | ◐ (texto do selo) | ◐ (% no HTML; "leve X" num pedido à parte) | ◐ (%, "Com Lidl Plus") | ◐ (selo: %, "PVPR") | ◐ ("Promoção até dd/MM") |
| Exige cartão | ✗ (não usa) | ◐ | ✅ (Lidl Plus, 71 artigos) | ◐ (selos Cartão Continente, a confirmar) | ◐ (Poupa Mais, a confirmar) |
| Validade | ✅ (datas exatas, inclui semanas futuras) | ◐ (do título do folheto) | ✅ ("07.12.–13.12.", inclui próxima semana) | ◐ ("até dd/MM" na pág. produto) | ✅ (meta: "De 8 a 14 de dezembro") |
| Categoria | ✅ | ✅ (árvore completa) | ◐ (só "Food", "F+V"…) | ✅ | ✅ (caminho do URL) |
| Imagem | ✅ | ✅ | ✅ | ✅ | ✅ |
| EAN | ✗ | ✗ | ✗ | ✅ (`gtin`) | ✗ |
| robots.txt | Permite | Permite (evitar `prefn`/`prefv`/`pesquisa`) | Permite (evitar `/q/search?id=`) | Permite (evitar `?pid`, `?start`, `?sz`, `/pesquisa`) | Permite (evitar `/on/demandware.store/`, `?start`, `?sz`) |

## Detalhe por insígnia

### Aldi — ✅ dificuldade 1, fragilidade 2
- Página `https://www.aldi.pt/oportunidades-da-semana.html` (Next.js). O `__NEXT_DATA__` tem `props.pageProps.apiData` com 222 produtos: `name`, `brandName`, `salesUnit` ("Unidade - 200 g"), `currentPrice.priceValue`, `strikePrice`, `basePrice` (€/kg), `promotionPrices[].validFromLocalDate/validUntilLocalDate`, imagens.
- Inclui promoções das **próximas semanas** (útil para "esta semana / próxima semana").
- Exemplo: *Chapata de Azeitonas* · Marca Exclusiva ALDI · Unidade 200 g · **0,99 €** (antes 1,19 €) · 4,95 €/kg · 07/12–13/12.

### Auchan — ✅ dificuldade 2, fragilidade 3
- O folheto semanal é uma **categoria da loja online** (`/pt/folheto-semanal-50-3/` → `cgid=FL24396000`). Descobre-se a partir de `/pt/folhetos/`.
- Paginação permitida: `…/Search-UpdateGrid?cgid=<id>&start=0&sz=200` (sem `prefn1`, que o `robots.txt` proíbe).
- Cada produto: `data-gtm` (nome, id, preço, marca, categoria), bloco de preço com `PVPR`/riscado e `-50%`, imagem. Os selos "leve X pague Y" carregam num pedido à parte (por confirmar na Fase 2).
- ⚠️ São preços da loja online. A Auchan diz que coincidem com o folheto, mas pode haver diferenças em loja física.
- Exemplo: *Vinho Tinto Cabeça de Toiro Bull's Temptation 0,75 L* · **5,99 €** · PVPR 11,99 € · −50%.

### Lidl — ✅ dificuldade 2, fragilidade 3
- O JSON do folheto (`endpoints.leaflets.schwarz/v4/flyer`) dá datas e o PDF, mas a **lista de produtos vem vazia**.
- A API interna de pesquisa do site devolve os artigos "disponíveis na loja": `https://www.lidl.pt/q/api/search?assortment=PT&locale=pt_PT&version=v2.0.0&q=*&fetchsize=100&offset=N`. Deu 308 artigos (239 alimentares), desta semana e da próxima, com preço, preço antes, % de desconto, embalagem, €/kg, preço Lidl Plus e o intervalo de datas no selo.
- É uma API **não documentada**: pode mudar sem aviso. Plano B: o **PDF do folheto tem texto** (`pdftotext` funciona), mas o layout mistura colunas (ex.: `1.892.39` = 1,89 e 2,39). Dá para extrair por posição, com mais esforço (dificuldade 4).
- Falta confirmar na Fase 2 se a API cobre o folheto todo (43 páginas).
- **Fase 2 (11/12):** uma recolha de teste deu 307 ofertas (138 com preço antes, 69 com preço Lidl Plus). Depois, a API passou a responder **401** a pedidos seguidos, mesmo a 1 pedido a cada 6 s, e manteve o bloqueio durante mais de 30 min. Um pedido isolado passa. Não insisti.
- **Plano B implementado (12/12):** quando a API recusa, o scraper lê os **PDFs dos folhetos** (semanal e fim de semana, desta semana e da próxima). A página de folhetos do site dá os identificadores; `endpoints.leaflets.schwarz/v4/flyer` dá as datas e o `pdfUrl` (o mesmo do botão "Descarregar"). O texto é lido com posições (`pdfjs-dist`, local e gratuito, sem OCR): cada produto acaba numa linha "nº <artigo>"; o preço grande fica à direita ou por baixo. Resultado: **711 ofertas em 24 s com 9 pedidos**; 240 de 248 produtos do folheto semanal reconhecidos; 113 de 114 descontos coerentes (preço antigo × % = preço). Sem imagens. Os PDFs (~77 MB) ficam em cache 14 dias.
- Exemplo: *Pepsi/7UP Refrigerante com Gás* · Emb. 1,75 L · **1,59 €** (antes 1,99 €) · 07/12–13/12.

### Continente — ✅ dificuldade 3, fragilidade 3
- Folhetos em iPaper (`folhetos.continente.pt/2026/12/semanal-50-…/`). O HTML do folheto traz URLs assinados para blocos JSON (`cdn.ipaper.io/…/Enrichments/…/PageX-Y.json`) com **1 949 produtos** do semanal (60 páginas): `productId` (= ID da loja online), nome e preço.
- ⚠️ O `price` do iPaper **nem sempre é o preço promocional**: no bacalhau dizia 25,99, e a página de produto tem 19,49 €/kg. Por isso o preço vem da **página de produto** (`/produto/x-<id>.html` redireciona para a página certa), que tem preço, PVPR/riscado, %, quantidade, €/kg, marca, **EAN** (`gtin`) e imagem.
- Custo: cada página de produto pesa ~1,7 MB. A 1 pedido/s, a 1.ª corrida demora ~35 min. Desde 12/12 há uma memória por produto: um produto lido num folheto não volta a ser lido enquanto continuar nos mesmos folhetos, a promoção não acabar e a leitura tiver menos de 7 dias. A grelha de categorias seria mais rápida, mas o `robots.txt` proíbe os parâmetros de paginação (`?cgid`, `&start=`, `&sz`).
- Validade: "até dd/MM" na página de produto. Se faltar, usa-se a semana do folheto.
- Exemplo: *Lombos de Bacalhau 4 Meses de Cura MSC Congelado Riberalves* · emb. 240 g · **6,54 €** · PVPR 13,09 € · −50% · 27,25 €/kg · EAN 5601809015216.

### Pingo Doce — ✅ dificuldade 3, fragilidade 3
- Também iPaper (`folhetos.pingodoce.pt/2026/poupe-esta-semana/continental-lojas-grandes/S50/`): **1 729 produtos** em 43 páginas. O nome é interno e abreviado, mas inclui a quantidade ("LOMBOS DE PANGASIUS PESCANOVA 400G").
- O preço do iPaper **coincide** com a página de produto nas 3 amostras (ex.: 0,4 kg × 10,48 €/kg = 4,19 €) e a página diz "Promoção até 14/12".
- A página de produto (`/home/produtos/x-<id>.html`) dá nome limpo, marca, imagem, €/kg e categoria, mas mostra o preço a 0,00 € no HTML. Por isso o **preço vem do iPaper**.
- **Sem "preço antes"** nesta fonte. O PDF do iPaper passa por `.ashx`, que o `robots.txt` proíbe, e não lhe toquei.
- Há folhetos regionais (Continental lojas grandes, Madeira, Açores) e de fim de semana. Proponho só "Continental lojas grandes" + "fim de semana".
- Exemplo: *Postas de Bacalhau Pascoal 700 g* · **13,99 €** (19,99 €/kg) · promoção até 14/12.

### Intermarché — ⛔ indisponível
- `intermarche.pt` responde com o captcha **DataDome** (`captcha-delivery.com`), tanto a `fetch` como a um browser Playwright normal. É uma proibição explícita: **não contornei**.
- Alternativa: o folhetos.pt tem o folheto Intermarché, mas só em **imagens** (`page-N.webp`) e um resumo de 5 destaques. Só dava com OCR (ver abaixo).

### El Corte Inglés — ⛔ indisponível
- `elcorteingles.pt` (incluindo `robots.txt` e `/supermercado/`) devolve **Akamai "Access Denied"** a `fetch` e ao browser. Não contornei.

### E.Leclerc — ❌ não viável sem OCR
- WordPress com folhetos em flipbook **Publuu** (iframe): páginas em imagem, servidas por CloudFront com URLs assinados e de curta duração. Cada loja é franquia e tem folheto próprio (Amora, Braga, Chaves…).
- Sem texto nem dados estruturados. Só com OCR, e sempre por loja.

### Minipreço — ❌ já não existe como site
- `minipreco.pt` e `www.minipreco.pt` já não resolvem (DNS). Que eu saiba, a rede foi comprada pela Auchan e as lojas estão a ser convertidas. Os folhetos Auchan devem cobrir essas lojas, mas convém confirmares.

### Mercadona — ➖ não aplicável
- A Mercadona não faz folhetos nem promoções (preço baixo todos os dias). `mercadona.pt` devolve uma página de erro a pedidos automáticos e não há loja online em Portugal.
- Com esta abordagem (preços de folheto), não entra.

## Agregadores avaliados

| Site | robots.txt | O que tem | Útil? |
|---|---|---|---|
| folhetos.pt | Permite tudo | Imagens das páginas (`cdn.folhetos.pt/…/page-N.webp`) + 5 destaques escritos à mão | Só com OCR (único caminho para o Intermarché) |
| Tiendeo | Proíbe `/api/`, `/graphql/`; `Crawl-delay: 10` | Folhetos em imagem (é também o SmartViewer da Auchan) | Não |
| KuantoKusta | Bloqueia (Akamai) | — | Não |
| ferramentas.nelsonviegas.com | `Disallow: /` | — | **Não abri**, para respeitar o `robots.txt`. A UX segue só a tua especificação |

## OCR local (Tesseract) — opção, não recomendada agora

Serviria para o Intermarché (via folhetos.pt) e o E.Leclerc. **Estimativa minha, não medida:**
- Texto corrido (nomes de produtos): ~85–90% das palavras corretas.
- O difícil é **ligar cada preço ao produto certo** em páginas com grafismo, preços em letra grande com cêntimos em expoente e várias colunas. Espero apanhar 60–80% das ofertas, e destas 10–25% com preço ou quantidade errados (ex.: "1,99" lido como "199", cêntimos perdidos).
- Para uma app que soma totais, isto obriga a revisão manual. Sugiro deixar para depois e, se quiseres, fazer um teste com uma página do Intermarché para medir a sério.

## Estado depois da Fase 2 (11/12/2026)

| Loja | Estado | Ofertas | Notas |
|---|---|---|---|
| Aldi | ✅ a funcionar | 224 | 85 de marca própria, 48 com preço antes |
| Auchan | ✅ a funcionar | ~2160 | preços da loja online; 412 só com cartão |
| Continente | ✅ a funcionar | ~2060 | página de produto por oferta: ~35 min no 1.º dia de cada folheto; nas outras corridas só lê o que mudou |
| Pingo Doce | ✅ a funcionar | ~1665 | sem preço antes; páginas de produto em cache 30 dias |
| Lidl | ✅ a funcionar (PDF) | ~711 | API bloqueada (401); dados lidos dos PDFs dos folhetos, sem imagens |
| Intermarché, El Corte Inglés | ⛔ indisponível | — | bloqueiam acessos automáticos; não contornado |
| E.Leclerc, Minipreço, Mercadona | ❌ / ➖ | — | só imagem / site extinto / sem folhetos |

## Riscos comuns

- **PVPR não é desconto.** O Continente, o Auchan e o Lidl mostram às vezes um preço riscado que é o **PVPR** (preço recomendado pela marca), não o preço anterior da loja. Desde 12/12 esse preço não conta como "antes": no Auchan, as ofertas com "antes" passaram de 1864 para 741.

- APIs/estruturas internas (Lidl, iPaper, SFCC, Next.js) podem mudar sem aviso. Cada scraper deve falhar sem estragar os dados anteriores.
- Continente e Auchan: preços da **loja online**, que podem diferir da loja física. A app já vai dizer que são preços de folheto/online.
- Os URLs assinados do iPaper expiram em ~1 dia: obter sempre a partir da página do folheto, na mesma corrida.
- Pingo Doce sem "preço antes": os destaques do PD não terão % de desconto (só preço e €/kg).
