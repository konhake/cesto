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
