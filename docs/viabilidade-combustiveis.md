# Viabilidade: preços dos combustíveis (DGEG)

Verificado a 20/12/2026.

## Fonte
Portal oficial **Preços dos Combustíveis Online** da DGEG (Direção-Geral de Energia e Geologia): https://precoscombustiveis.dgeg.gov.pt.

Criado pelo Decreto-Lei n.º 243/2008. Cada posto é obrigado a comunicar o preço **antes** de o alterar, com dia e hora.

### Pode-se usar?
**Sim.** O portal diz:

> "A informação disponível neste sítio é gratuita, podendo ser utilizada livremente. A reutilização desta informação deverá assegurar a adequada identificação da Direção-Geral de Energia e Geologia enquanto fonte dos dados, bem como a indicação da data-hora da última atualização dos preços e a reprodução fiel de toda a informação."

Daqui resultam três regras para a app:
1. Mostrar sempre "Fonte: DGEG".
2. Mostrar a data-hora de atualização de cada preço.
3. Não alterar os preços. O "preço efetivo estimado" com descontos aparece **à parte** e rotulado como estimativa, nunca no lugar do preço oficial.

### Outras verificações
- **`robots.txt`:** só proíbe `/media/*` e `/files/*`. `/api/` é permitido.
- **Acesso:** não precisa de chave nem de autenticação.
- **Origem dos endpoints:** são os mesmos que o próprio site usa no browser (jQuery `$.ajax`).
- **Cobertura:** só Portugal continental. Açores e Madeira não estão neste portal.

## Endpoints (GET, JSON)
Base: `https://precoscombustiveis.dgeg.gov.pt/api/PrecoComb`

Todas as respostas têm a forma `{ status, mensagem, resultado, token }`.

| Endpoint | Para quê | Tamanho |
|---|---|---|
| `GetTiposCombustiveis` | 14 tipos (`Id`, `Descritivo`, `UnidadeMedida`, `fl_rodoviario`, `fl_ativo`) | 2 KB |
| `GetMarcas` | 80+ marcas (`Id`, `Descritivo`) | 3 KB |
| `GetDistritos` | 18 distritos do continente | 0,7 KB |
| `GetMunicipios?idDistrito=N` | concelhos de um distrito | pequeno |
| `GetTiposPostos` | Autoestrada / Hipermercado / Outro | 0,2 KB |
| **`PesquisarPostos?idsTiposComb=N&qtdPorPagina=5000&pagina=1`** | **todos os postos com preço desse combustível**, do mais barato para o mais caro | 0,2–1,1 MB |
| `GetDadosPosto?id=N` | detalhe de um posto: horário, serviços, todos os combustíveis | 1 pedido por posto |
| `PMD` / `PMDGrafico` | preço médio diário nacional | pequeno |

### Campos de `PesquisarPostos`
Um registo por posto:

```json
{"Id":69253,"Nome":"BXPRESS - VALE DE CAMBRA","TipoPosto":"Outro","Municipio":"Vale de Cambra",
 "Preco":"1,719 €","Marca":"BXPRESS","Combustivel":"Gasóleo simples","DataAtualizacao":"2026-12-15 09:15",
 "Distrito":"Aveiro","Morada":"EN227 - km 1,150 - Av. Vale do Caima","Localidade":"Vale de Cambra",
 "CodPostal":"3730-200","Latitude":40.84081,"Longitude":-8.39694,"Quantidade":2899}
```

- **Preço:** vem como texto em pt-PT (`"1,719 €"`); tem de ser convertido para número.
- **Data:** é hora de Portugal, sem fuso.
- **Coordenadas:** os 3131 postos têm coordenadas.
- **Datas devolvidas:** a API só devolveu preços atualizados nos últimos ~10 dias (11/12 a 20/12).

### Tipos de combustível usados

| Tipo na app | Id DGEG | Postos com preço |
|---|---|---|
| `gasoleo_simples` | 2101 Gasóleo simples | 2899 |
| `gasoleo_aditivado` | 2105 Gasóleo especial | 2911 |
| `gasolina_95_simples` | 3201 Gasolina simples 95 | 3067 |
| `gasolina_95_aditivada` | 3205 Gasolina especial 95 | 1435 |
| `gasolina_98_simples` | 3400 Gasolina 98 | 526 |
| `gasolina_98_aditivada` | 3405 Gasolina especial 98 | 1149 |
| `gpl` | 1120 GPL Auto | 433 |
| `gnc` | 1143 GNC (€/kg) | 5 |

Ficam de fora: biodiesel, gasóleo colorido e de aquecimento, mistura 2 tempos, GNL e GNC em €/m³.

## Volume
- **Postos:** 3131 distintos.
- **Marcas:** 55 diferentes. As principais são GALP (631), REPSOL (472), BP (465), PRIO (245), "Genérico" (227), INTERMARCHÉ (217), ALVES BANDEIRA (159), CEPSA (134), MOEVE (105), FREITAS (60), SHELL (45), PINGO DOCE (38), OZ Energia (32), AUCHAN (31) e LECLERC (19).
- **Download:** 8 pedidos (um por combustível), ~4,6 MB no total, ~0,5 s cada.
- **JSON normalizado:** 1,4 MB com chaves completas, ~210 KB com gzip (o GitHub Pages serve com gzip). Com chaves curtas deve ficar perto de 0,8 MB, ~150 KB com gzip.
- **Por distrito:** o maior (Porto, 453 postos) teria ~210 KB.

## Frequência de atualização
- Os postos comunicam cada mudança antes de a aplicar. Na prática, muitas alterações são às 00:00 e de manhã.
- Recolha prevista: **3 vezes por dia** (≈ 07:17, 12:47 e 19:37, hora de Portugal), no GitHub Actions. Fica no mesmo workflow dos folhetos ou num separado.
- **Carga:** 8 pedidos com 1,2 s de intervalo, ou seja, ~10 s por recolha.

## Plano de cache e publicação
1. **Recolha:** `scraper/fuel` usa o `http.ts` existente (robots.txt, User-Agent identificável, 1 pedido/s, cache em disco).
2. **Ficheiros escritos:**
   - `public/data/fuel/index.json`: `generatedAt`, contagens, distritos e concelhos, marcas normalizadas, e a fonte ("DGEG").
   - `public/data/fuel/stations.json`: **um só ficheiro** compacto, porque "Todo o país" e "Perto de mim" precisam de todos os postos e ~150 KB com gzip é aceitável. Partir por distrito só se passar de ~300 KB com gzip.
3. **Validação antes de gravar:**
   - pelo menos 2000 postos;
   - preços entre 0,50 e 4,00 €/L (GPL e GNC com limites próprios);
   - datas válidas.
   - Se falhar, **mantém o último JSON bom** e regista o erro em `index.json` (`lastError`, `lastAttemptAt`), como nos folhetos.
4. **Na app:**
   - preços com mais de 30 dias ficam "desatualizado" e não entram nos "mais baratos";
   - aviso se o `generatedAt` tiver mais de 24 h;
   - offline: o service worker guarda o último JSON e mostra a data.
5. **Horários:** `GetDadosPosto` obriga a 3131 pedidos (~1 h a 1 pedido/s). Ficam de fora para já. Se fizerem falta, recolhem-se uma vez por semana, aos poucos.

## Exemplos reais
Recolhidos a 20/12/2026, gasóleo simples:

| Marca | Posto | Concelho, distrito | Preço | Atualizado |
|---|---|---|---|---|
| BXPRESS | BXPRESS - Vale de Cambra | Vale de Cambra, Aveiro | 1,719 €/L (o mais barato do país) | 15/12 09:15 |
| GALP | Petrogir Santa Luzia N/S | Mealhada, Aveiro | 1,976 €/L | 18/12 09:00 |
| BP | PA - Vila Nova de Tazem | Gouveia, Guarda | 2,034 €/L | 14/12 09:00 |
| BP | BP Valadares (Este) | Vila Nova de Gaia, Porto | 2,024 €/L | 15/12 09:10 |
| CEPSA | CEPSA Cruto - Vila Verde | Vila Verde, Braga | 1,916 €/L | 20/12 00:00 |

O gasóleo simples variou entre 1,719 e 2,216 €/L no país.

## Riscos
- **A API não é documentada.** É a que o site usa e pode mudar sem aviso. Se mudar, a recolha falha, a app mantém os últimos dados bons e mostra a data.
- **Marcas a normalizar:**
  - "Genérico" (227 postos) é um posto sem marca e fica em "Outras";
  - MOEVE é a nova marca da Cepsa: proponho juntá-las no filtro "Cepsa/Moeve";
  - "PETROPRIX " traz um espaço a mais;
  - há grafias diferentes entre maiúsculas e minúsculas.
- **Sem Açores e Madeira.**
- **Descontos de supermercado:** não vêm da DGEG. Vão num ficheiro editado à mão (`partnerships.json`), com fonte e data de verificação.
