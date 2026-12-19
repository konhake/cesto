# Auditoria da interface (19/12)

Os 5 maiores problemas de clareza antes desta mudança, e o que mudou. As capturas "antes" estão em `e2e/screenshots/antes-depois/`. As capturas "depois" são geradas por `npm run e2e` e `npm run e2e:contas` em `e2e/screenshots/`.

1. **O Comparar não respondia à pergunta "onde compro?".**
   - **Antes:** era preciso abrir cartões, ou ler uma tabela com "Opção / Total / Poupa / Líquido". O "Recomendado" podia aparecer ao lado de "Poupa −8,43 €" (porque cobria mais itens), o que parece contraditório.
   - **Agora:** o separador **Poupar** abre com uma resposta: "Mais barato: Auchan, 7,50 €".
     - Logo por baixo estão os avisos: itens que faltam nessa loja, itens sem preço e ofertas que acabam antes do fim da semana.
     - Há um semáforo (verde/amarelo/vermelho) que diz em palavras se repartir compensa, por exemplo "Compensa: assim tens tudo".

2. **"Geral / Específico" era jargão.**
   - **Antes:** a pessoa tinha de perceber a diferença antes de adicionar um item.
   - **Agora:** ao escrever aparecem dois botões grandes, "Qualquer um, o mais barato" e "Escolher produto". Cada um tem uma linha a explicar o que acontece, por exemplo "12 produtos nos folhetos · desde 0,89 € (Lidl)" ou "Não está nos folhetos desta semana · fica na lista sem preço".

3. **Nos Destaques, adicionar à lista estava escondido.**
   - **Antes:** era preciso tocar na oferta e escolher num menu. Os filtros estavam em listas pendentes.
   - **Agora:** o separador **Ofertas** tem:
     - um botão "+ Adicionar à lista" em cada oferta, com "Desfazer";
     - as categorias em chips;
     - "Maior desconto / Mais barato" num seletor de dois botões.

4. **O item da lista não dizia o que ia acontecer.**
   - **Antes:** mostrava só "desde 1,29 €", sem loja. Um produto escolhido que saía do folheto parecia ter preço.
   - **Agora:** cada item tem uma linha de estado:
     - "Mais barato: Lidl · 1,29 €"
     - "Escolhido: Leite X · 0,89 € no Pingo Doce"
     - "Escolhido: … · já não está em folheto · parecido desde …"
     - "Sem preço nos folhetos"

5. **"Lojas" misturava definições com a navegação principal, e não havia ajuda.**
   - **Agora:**
     - O separador chama-se **Conta**: tem quem está ligado, o plano familiar, as lojas e as definições.
     - Há um "?" no Poupar e no Plano familiar.
     - Na primeira vez aparecem 3 ecrãs de boas-vindas.
     - Os formulários dizem sempre o que falta, por baixo do campo e não num toast que desaparece.
     - Enquanto carrega aparecem esqueletos (só `opacity`).

## Redesenho simples (19/12)

Cópia do estado anterior: tag e ramo `backup-antes-redesenho-simples`.

**O que confundia**
- Havia 4 separadores e duas formas de ver preços: a Lista e o Poupar.
- Os totais apareciam num separador à parte.
- O "Recomendado" aparecia ao lado de uma poupança negativa.
- As ofertas eram uma lista de produtos soltos, sem comparação entre lojas.
- O editor tinha muitas opções técnicas à vista.

**Agora**
- **3 separadores:** Ofertas (página inicial), Cesto e Conta.
- **Ofertas:** secções por tipo de produto, com "Melhores poupanças desta semana" no topo. Cada cartão diz onde está mais barato ("Mais barato no Aldi: 2,49 €/kg") e mostra a diferença nas outras lojas. "Adicionar ao cesto" abre uma folha com a loja e a quantidade.
- **Cesto:** itens agrupados por loja, com o total e a poupança face à loja única mais cara. "Ver alternativas" compara "Só no X" com "Repartir por A + B", já a contar o custo de ir a mais uma loja.
- **Conta:** Perfil · Plano familiar · Supermercados que uso (com cartões) · Preferências (semana, custo por loja extra, vales, tema) · Ajuda · Diagnóstico · Terminar sessão.
- **Cores e botões:** o verde é só para o mais barato e para a poupança; as etiquetas de desconto são neutras. Os botões já não aparecem em maiúsculas.

**Agrupamento** (`shared/product-grouping.ts`): junta ofertas da mesma categoria, do mesmo tipo de produto (nome normalizado, sem marca nem tamanho) e da mesma unidade (kg, L ou un), e compara o preço por unidade. Se tiver dúvidas, não junta.

Limites:
- ofertas sem quantidade ficam de fora;
- não junta garrafeira, animais, casa e lazer nem "outros";
- nomes de uma só palavra só se juntam em fruta, talho e peixaria;
- "Kiwi" e "Kiwi Verde" ficam separados;
- quando os preços por unidade variam mais de 3×, o grupo é desfeito;
- marcas diferentes com o mesmo nome genérico podem juntar-se (ex.: "Bombons de Chocolate").
