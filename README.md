# Cesto

Compara os folhetos dos supermercados e diz onde a tua lista de compras fica mais barata, numa só loja ou repartida por 2–3.
Uso pessoal, sem custos. As ofertas veem-se sem conta; a lista pede conta (Firebase Spark, grátis) e pode ser partilhada com a família. Sem Firebase configurado, a lista fica só no dispositivo. Ver [docs/contas-firebase.md](docs/contas-firebase.md).

Lojas com dados: **Aldi, Auchan, Lidl, Continente, Pingo Doce**. As razões para as outras estão em [docs/viabilidade-fontes.md](docs/viabilidade-fontes.md).

## Correr localmente

Precisas de Node 22+ (testado com 24).

```bash
npm install
npm run scrape                 # recolhe todas as lojas → public/data/*.json
npm run scrape -- --only aldi,lidl   # só algumas (rápido)
npm start                      # app em http://localhost:4200
```

Cada execução de `npm run scrape` respeita o `robots.txt`, faz no máximo 1 pedido por segundo por site (o Lidl, 1 a cada 20 s) e usa a cache em `scraper/.cache/`.
A primeira recolha do **Continente** e do **Pingo Doce** demora ~30–40 min, porque cada produto tem uma página própria. As lojas correm em paralelo. Nas recolhas seguintes, o Pingo Doce só lê produtos novos e o Continente só volta a ler os produtos que mudaram de folheto ou cuja promoção acabou (a memória fica em `scraper/.cache/continente-produtos.json`, guardada entre corridas pela cache do GitHub Actions). O `robots.txt` do Continente proíbe paginar a grelha de categorias (`?cgid`, `&start=`, `&sz`), por isso não há atalho mais rápido.

Outros comandos:

| Comando | O que faz |
|---|---|
| `npm run test:logic` | Testes unitários (quantidades, €/kg, promoções, repartição, parsers) |
| `npm run scrape:try -- lidl` | Corre um scraper e mostra um resumo, sem gravar |
| `npm run build:prod` | Build de produção em `dist/cesto/browser` |
| `npm run e2e` | Fluxo completo no browser (telemóvel e desktop, claro e escuro) + screenshots em `e2e/screenshots/`. Precisa do build e de `npx playwright install chromium` |

Se um scraper falhar, os dados anteriores dessa loja ficam como estavam. O erro fica em `scraper/.logs/` e no `index.json`, e a app mostra "dados de dd/MM" em Lojas.

## Publicar no GitHub Pages (grátis)

1. Cria um repositório **privado ou público** no GitHub (ex.: `cesto`). Com o plano gratuito, o Pages num repositório privado só funciona em contas Pro. Se a tua conta for gratuita, o repositório tem de ser público. Os dados são preços públicos e não há nada pessoal no código.
2. Liga o repositório local e envia:
   ```bash
   git remote add origin https://github.com/<o-teu-utilizador>/cesto.git
   git push -u origin main
   ```
3. No GitHub, em **Settings → Pages → Build and deployment → Source**, escolhe **GitHub Actions**.
4. Em **Settings → Actions → General → Workflow permissions**, escolhe **Read and write permissions**, para o workflow poder guardar os dados.
5. Vai a **Actions → "Recolher folhetos e publicar" → Run workflow** para a primeira recolha (~40 min).
   No fim, a app fica em `https://<o-teu-utilizador>.github.io/cesto/`.
6. Daí em diante corre sozinho: **segunda, terça, quinta e sexta de manhã**, no dia em que cada folheto muda (segunda: Aldi e Lidl; terça: Continente e Pingo Doce; quinta: Auchan; sexta: fins de semana). Cada `git push` para `main` volta a publicar a app (sem recolher).

No telemóvel, abre o endereço no Chrome e escolhe **Adicionar ao ecrã principal**. Funciona offline com os últimos dados.

> Os sites das lojas podem tratar os IPs do GitHub de forma diferente do teu IP de casa. Se uma loja falhar sempre no Actions, corre `npm run scrape -- --only <loja>` localmente e faz `git push` dos ficheiros em `public/data/`.

## Estrutura

```
shared/      modelo Offer, quantidades, €/kg, categorias, promoções e algoritmo de comparação (usado pela app e pelo scraper)
scraper/     um módulo por loja (StoreScraper), HTTP com robots.txt/rate limit/cache, run.ts
public/data/ index.json + <loja>.json (gerados)
src/app/     app Angular + Ionic (Lista, Comparar, Destaques, Lojas)
e2e/         teste de ponta a ponta com Playwright
```

## Passar a lista para outro telemóvel

Lista → ⋮ → **Exportar (JSON)** copia ou partilha a lista. No outro telemóvel: ⋮ → **Importar** e colar.
Também aceita texto simples, um item por linha (`2 leite`, `batata 3 kg`).
