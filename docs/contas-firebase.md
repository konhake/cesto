# Contas e plano familiar: Firebase (plano Spark, grátis)

O Cesto só usa **Firebase Authentication** e **Cloud Firestore**, no plano **Spark**: não pede cartão de crédito. Não há Storage, Cloud Functions, plano Blaze nem APIs pagas.

Enquanto `apiKey` estiver vazio em `src/environments/environment.ts`, a app funciona como antes: sem contas, com as listas só no dispositivo.

## 1. Criar o projeto (uma vez, ~10 minutos)

1. Abre https://console.firebase.google.com e entra com a tua conta Google.
2. **Criar projeto**: dá-lhe o nome `cesto`.
   - Podes desligar o Google Analytics, porque não é preciso.
   - Se em algum momento te pedirem cartão ou para mudar para o plano Blaze, **cancela**: nada disto precisa.
3. **Authentication → Começar → Método de início de sessão**:
   - Liga **Email/palavra-passe** (só a primeira opção; a "ligação por email" fica desligada).
   - Liga **Google**: escolhe o teu email de suporte e guarda.
4. **Authentication → Definições → Domínios autorizados**: adiciona `konhake.github.io`.
   - `localhost` já lá está.
5. **Firestore Database → Criar base de dados**:
   - Localização: `eur3 (europe-west)`.
   - Começa em **modo de produção**, que bloqueia tudo até publicares as regras (passo 3).
6. **Definições do projeto (roda dentada) → Geral → As tuas apps → Web (`</>`)**:
   - Regista a app com o nome `Cesto web`. Não é preciso o Hosting.
   - Copia os valores do objeto `firebaseConfig` para `src/environments/environment.ts`.
   - Estes valores não são segredos: quem protege os dados são as regras.

## 2. Android (login Google na app instalada)

1. Em **Definições do projeto → Geral → As tuas apps**, adiciona uma app **Android**:
   - Nome do pacote: `pt.cesto.app`
   - **SHA-1** da chave de assinatura do APK:
     `D8:2B:4B:48:E1:C2:CA:36:F3:82:E0:6B:C0:9C:78:5F:98:75:38:E5`
   - SHA-256 (opcional):
     `8C:5F:EF:1E:B0:3E:5F:F7:FC:9E:D5:22:28:05:E1:F4:1C:51:45:2C:04:04:94:CC:6A:21:DA:8C:93:28:76:2B`
2. Descarrega o `google-services.json` e põe-no em `android/app/google-services.json`.
3. Volta a gerar o APK: `npm run build:prod && npx cap sync android`, depois a build do Android como antes.

Sem este ficheiro, o APK abre na mesma e o login por email funciona; só o botão "Continuar com Google" dá erro no telemóvel.

O login Google nunca usa `signInWithRedirect`, porque dá ecrã branco no WebView:

| Onde | Como |
|---|---|
| Web | `signInWithPopup` |
| Android | plugin `@capacitor-firebase/authentication`, com `skipNativeAuth`, e depois `signInWithCredential` |

## 3. Publicar as regras do Firestore

As regras estão em [`firestore.rules`](../firestore.rules), com comentários. Há duas formas de as publicar:

- **Pela consola (mais simples).** Em Firestore Database → **Regras**, apaga o que lá está e cola o conteúdo de `firestore.rules`. Depois carrega em **Publicar**.
- **Pela linha de comandos:**
  ```
  npx firebase login
  npx firebase deploy --only firestore:rules --project <id-do-projeto>
  ```
  O `<id-do-projeto>` aparece em Definições do projeto, por exemplo `cesto-1a2b3`.

Sempre que mudares `firestore.rules`, publica outra vez.

## 4. Testes automáticos das regras (já correm no PC)

Correm nos emuladores locais do Firebase, sem tocar no projeto real. O Java vem do Android Studio (`jbr`), por isso não é preciso instalar Java.

| Comando | O que testa |
|---|---|
| `npm run test:rules` | 26 casos: o que cada pessoa pode e não pode ler/escrever |
| `npm run e2e:contas` | duas contas `@example.com` (telemóvel claro + desktop escuro): criar conta, lista, plano familiar, convite, tempo real, romper ligação |
| `npm run test:logic` | lógica pura: pesquisa, editor, convites, plano familiar com um repositório falso, agrupamento de ofertas e cesto |

## 5. Lista para testar à mão no Rules Playground

Abre Firestore → Regras → **Rules Playground**, ou o separador "Simulador de regras". Para cada linha:

1. Escolhe o tipo de pedido.
2. Escreve o caminho.
3. Liga "Autenticado" com o UID indicado.
4. Para escritas, cola os dados.

Usa UIDs inventados, por exemplo `ana1`, `rui2` e `ze3`, e uma família `fam_AAAAAAAAAAAAAAAAAAAA`.

**Ler e escrever**

| # | Pedido | Caminho | Autenticado como | Esperado |
|---|---|---|---|---|
| 1 | get | `/users/ana1` | ana1 | ✅ permitido |
| 2 | get | `/users/ana1` | rui2 | ❌ negado |
| 3 | get | `/users/ana1` | (sem sessão) | ❌ negado |
| 4 | create | `/spaces/ana1/lists/semana` com `{name:"Semana", createdBy:"ana1", createdAt:<timestamp>, updatedAt:<timestamp>, archived:false, order:0}` | ana1 | ✅ |
| 5 | get | `/spaces/ana1/lists/semana` | rui2 | ❌ |
| 6 | create | `/spaces/ana1/lists/x` | rui2 | ❌ (espaço pessoal de outra pessoa) |
| 7 | get | `/families/fam_AAAAAAAAAAAAAAAAAAAA` | quem não é membro | ❌ |
| 8 | create | `/families/ana1` (id sem o formato `fam_…`) | ana1 | ❌ (impede fingir uma família com o UID de outra pessoa) |
| 9 | get | `/spaces/fam_AAAAAAAAAAAAAAAAAAAA/lists/semana` | quem não é membro | ❌ |
| 10 | list | `/invites` com filtro `createdBy == rui2` | ana1 | ❌ (só vês os teus convites) |
| 11 | create | `/invites/ABCD12` | qualquer | ❌ (o código não pode ter 1, 0, O nem I) |
| 12 | update | `/families/fam_…` mudando `ownerUid` | membro que não é dono | ❌ |
| 13 | delete | `/families/fam_…` com `memberCount: 2` | dono | ❌ (só se ficar sozinho) |

**Com dados existentes**

As linhas 7–13 precisam de dados que já existam no Firestore. O Playground simula com a base de dados real, e as tuas próprias contas de teste servem.

O mais prático é confiar nos 26 testes automáticos (`npm run test:rules`), que cobrem estes e mais casos. Isto inclui:

- convite expirado ou revogado;
- plano cheio (6);
- sair do plano;
- o dono remover alguém;
- os dois contadores (`memberCount`) sempre certos.

## 6. Limites do plano Spark (gratuito)

Por dia: 50 000 leituras, 20 000 escritas, 20 000 apagamentos e 1 GiB guardado.

Para duas pessoas com listas de compras, isto fica muito longe do limite. Se algum dia fosse ultrapassado, o Firestore só recusa pedidos até ao dia seguinte; não cobra nada.
