Scripts de sondagem usados na Fase 1 (ver `docs/viabilidade-fontes.md`). Não fazem parte do pipeline.
- `robots.mjs <host...>` — descarrega robots.txt
- `get.mjs <url...>` — fetch simples (1 pedido/s)
- `probe.mjs <nome> <url>` — Playwright: regista pedidos JSON/XHR, screenshot
- `ipaper.mjs <url-folheto> [saida.json]` — junta todos os produtos de um folheto iPaper
