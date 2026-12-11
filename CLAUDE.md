# Cesto — regras do projeto

App pessoal (2 pessoas) que compara folhetos de supermercados em Portugal. Não comercial, sem contas, sem paywall.

## Não negociável
- **Zero custos, zero cartão de crédito.** Nada de Firebase Storage/Blaze/Cloud Functions, APIs pagas ou LLM pago para extrair dados. OCR só local e gratuito (ex.: Tesseract), e só com aprovação.
- Sem login nem backend pago. Lista de compras no dispositivo (IndexedDB/localStorage).
- Stack: Angular (standalone + Signals, sem NgModules) + Ionic, PWA instalável, pronto para Capacitor Android. TypeScript estrito.
- UI em PT-PT, tom calmo e curto, claro/escuro, mobile-first (390x844), boa em desktop.
- CSS: proibido `backdrop-filter`, `filter: blur()`, `will-change` e efeitos pesados de GPU (ecrãs pretos no Android WebView). Animações só com `transform`/`opacity`.
- Scraping: respeitar `robots.txt`, User-Agent identificável, 1 pedido/s por domínio, cache em disco, uso pessoal. Se um site proibir, **não contornar**: marcar "indisponível" e avisar.
- Sem dados pessoais reais em testes.
- Preços `1,29 €` (pt-PT), datas `dd/MM`. Alvos de toque ≥ 44px.
- Nunca mostrar um total sem avisar quando faltam itens ou a oferta caduca.

## Estrutura prevista
- `scraper/` — Node + TS, um módulo por loja, interface `StoreScraper { id; name; fetchOffers(): Promise<Offer[]> }`. Falha não estraga dados bons.
- `public/data/index.json` + `public/data/<loja>.json` — dados estáticos lidos pela app.
- Publicação: GitHub Pages + GitHub Actions agendado.

## Fases
1. Viabilidade das fontes → `docs/viabilidade-fontes.md`. **Parar e pedir decisão ao utilizador.**
2. Pipeline de dados. 3. App. Capacitor/sync/histórico ficam para depois.
