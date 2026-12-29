# Segurança do Cesto

Revisão de 29/12/2026. O Cesto é uma app pessoal para 2 pessoas: sem pagamentos, sem dados sensíveis além do email e das listas. O objetivo foi fechar o que era fácil de abusar e deixar escrito o que fica por decidir.

Ponto de regresso: tag e ramo `backup-antes-seguranca-update` (ver "Como voltar atrás" no fim).

---

## 1. O que foi verificado

| Área | Verificado |
|---|---|
| Regras do Firestore | Negação por defeito, isolamento por utilizador e por família, escalada de privilégios, convites, validação de campos e tamanhos |
| Segredos | Histórico inteiro do git com gitleaks; `.gitignore`; ficheiros sensíveis nunca commitados |
| App web | HTML dinâmico, links, CSP, referrer, scripts externos, `npm audit`, service worker, localStorage, sair da conta, Diagnóstico |
| Contas | Palavra-passe, recuperação, email confirmado, reautenticação, apagar conta, sair |
| Privacidade | Localização ("Perto de mim"), texto de Privacidade |
| Android | Backup, tráfego em claro, componentes exportados, permissões, WebView, R8, keystore, logs |
| GitHub Actions | Permissões, versões fixas, segredos, onde os scrapers escrevem, validação dos dados |

---

## 2. Achados por gravidade

### Alta (corrigidos)

1. **Um utilizador podia pôr no perfil um `familyId` de uma família onde não estava.** As regras de leitura da família confiam nesse campo, por isso dava para ler listas de outra família. Agora `familyId` só pode ser `null`, ficar igual ou apontar para uma família onde já existe o documento de membro do próprio (`existsAfter`).
2. **Itens e listas aceitavam qualquer campo e qualquer tamanho.** Dava para encher o Firestore (e a quota gratuita) com documentos enormes, ou escrever HTML num campo. Agora cada documento tem `hasOnly` (só campos conhecidos), tamanhos máximos (nome do item ≤ 120, nome da lista ≤ 60, equivalentes ≤ 50 × 160; não há campo de notas, por isso `hasOnly` recusa-o) e `qty` entre 1 e 99.
3. **`createdBy`, `createdAt` e `addedBy` podiam ser alterados** depois de criados (alguém podia "assinar" pelo outro). Agora são imutáveis, e `createdAt` tem de ser a hora do servidor.

### Média (corrigidos)

4. **Convites:** código de 6 caracteres sem limite de usos. Agora são 8 caracteres sem ambíguos (sem `I`, `O`, `0`, `1`), válidos 24 h, com `maxUses` (5 por defeito) e contador `uses` que só sobe 1 de cada vez, no mesmo lote em que se cria o membro. Leitura só por código exato (`get`, nunca `list`). Os códigos antigos de 6 continuam a funcionar até expirarem.
5. **Criar ou entrar numa família sem email confirmado.** Agora as regras exigem `email_verified` (o Google conta como confirmado) e a app mostra "Confirma o teu email" com "Já confirmei" e "Enviar outra vez".
6. **Palavra-passe mínima de 6.** Agora 10, e recusa as óbvias (`1234567890`, `palavrapasse`, o próprio email ou nome). Há um botão para mostrar e esconder.
7. **"Esqueci-me da palavra-passe" dizia se o email existia.** Agora a mensagem é sempre a mesma.
8. **Operações sensíveis sem reautenticação.** Agora pedem a palavra-passe (ou o Google) antes de mudar a palavra-passe, romper o plano familiar e apagar a conta.
9. **Sem CSP.** Agora há uma CSP em `<meta>`, com hashes dos scripts inline (ver 4.3).
10. **Android:** `allowBackup` estava ligado (as listas e a sessão iam para o backup da Google) e não havia configuração de rede. Agora há backup desligado, só HTTPS e nenhum acesso a ficheiros na WebView.
11. **Actions:** permissões largas e versões por etiqueta (`@v4`). Agora as permissões são mínimas por job e cada action está fixada por SHA.

### Baixa (corrigidos)

12. Sair da conta deixava a cache do Firestore (IndexedDB) e chaves locais do utilizador. Agora fecha o Firestore, apaga a cache e as chaves `*.<uid>`.
13. O Diagnóstico mostrava o email e IDs completos. Agora mascara emails (`a•••@exemplo.com`), UIDs, tokens, chaves e coordenadas.
14. Links externos com `rel="noopener"` apenas. Agora `noopener noreferrer`, e só `https` (ou `http` onde faz sentido, como mapas).
15. Imagens de ofertas com URL não-https eram aceites. Agora são descartadas (hoje todas as 11 165 são https).
16. Os ficheiros de dados públicos não eram validados. Agora há validação de esquema antes de publicar e, se um ficheiro vier estranho, repõe-se o último bom.

---

## 3. O que foi corrigido (lista de mudanças)

### 3.1 Regras do Firestore (`firestore.rules`)
- Negação por defeito; `users/{uid}` só o próprio (ler e escrever).
- Perfil: só campos conhecidos, email ≤ 254, `createdAt` = hora do servidor e imutável, `familyId` como em (1).
- Listas e itens: `hasOnly`, tamanhos e tipos; `createdBy`/`createdAt`/`addedBy` imutáveis; `updatedBy` tem de ser quem escreve.
- Famílias: só o dono altera; `ownerUid`/`createdAt` imutáveis; criar exige email confirmado.
- Membros: cada um apaga o seu; o dono remove os outros; entrar exige email confirmado e um convite válido (não expirado, não revogado, com usos livres, família abaixo do limite).
- Convites: código `^[A-HJ-NP-Z2-9]{8}$`, `maxUses` 1–10, `uses` começa a 0; o dono revoga; quem entra só soma 1.
- Testes: `firestore-tests/rules.test.ts`, **42 testes** com `@firebase/rules-unit-testing`.

### 3.2 Segredos e repositório
- `.gitignore` com keystores, `keystore.properties`, `google-services.json`, `.env*`, `*.apk`, `*.aab`, credenciais.
- `.gitleaksignore` com 2 falsos positivos documentados (ver 5.2).
- `.github/dependabot.yml`: npm (agrupado) e Actions, todas as segundas às 07:00 (Lisboa).

### 3.3 App web
- `scripts/csp.mjs`: escreve a CSP depois do build (hashes dos scripts inline) e atualiza o `ngsw.json`. Corre no `build:prod`, no APK, no workflow e em todos os e2e.
- `<meta name="referrer" content="strict-origin-when-cross-origin">`.
- `shared/security.ts`: `safeUrl` (só https/http), `redact` (máscara para o Diagnóstico) e `passwordProblem`.
- Sair da conta: `closeFirestore()` + limpeza local; apagar a conta é completo e pode repetir-se (convites meus → sair da família → listas pessoais → perfil → utilizador).

### 3.4 Android
- `AndroidManifest.xml`: `allowBackup="false"`, `dataExtractionRules`, `usesCleartextTraffic="false"`, `networkSecurityConfig`.
- `res/xml/network_security_config.xml`: só HTTPS, só certificados do sistema.
- `MainActivity`: WebView sem acesso a ficheiros nem a conteúdo.
- `file_paths.xml`: o FileProvider só expõe `cache/updates/` (o APK descarregado).
- `proguard-rules.pro`: regras para os plugins Capacitor; R8 ligado no release.
- Permissões: `INTERNET`, localização (aproximada e precisa; só pedida em "Perto de mim") e `REQUEST_INSTALL_PACKAGES` (para o aviso de nova versão). Só a `MainActivity` é `exported` (é o launcher); o `FileProvider` não é exportado.
- WebView debug: o Capacitor só o liga em builds de debug (`webContentsDebuggingEnabled` não está ligado no release).

### 3.5 GitHub Actions (`.github/workflows/pages.yml`)
- `permissions: contents: read` no topo; `contents: write` só no job que faz commit dos dados; `pages: write` e `id-token: write` só no job que publica.
- Todas as actions fixadas por SHA (com a versão em comentário).
- O input manual `lojas` passa por variável de ambiente e é validado (`^[a-z0-9,-]{1,100}$`), sem interpolação direta na shell.
- Depois dos scrapers: `npx tsx scraper/src/validate.ts --restore` valida `public/data/*.json` (`shared/data-schema.ts`) e repõe do último commit o que vier mal. O commit falha se houver ficheiros alterados fora de `public/data`.
- `partnerships.json`: só texto simples, sem HTML; links só `https`.
- Nenhum passo imprime segredos (não há segredos no workflow).

---

## 4. Detalhes por área

### 4.1 HTML dinâmico
Não há `innerHTML`, `outerHTML`, `insertAdjacentHTML` nem `bypassSecurityTrust*` no código da app. Sítios com URLs dinâmicos, todos validados:
- `combustivel.page.ts`: link do mapa (coordenadas do posto, `https://www.google.com/maps/...`), `sourceUrl` e link das parcerias (`safeUrl`).
- Imagens das ofertas (`[src]`): só `https` (`data.service.ts`).

### 4.2 Scripts externos e SRI
Não há scripts de CDN: tudo vem no bundle. A única exceção é o login Google na web, que carrega `https://apis.google.com` (o SDK do Firebase). Esse script muda sem aviso, por isso não pode levar SRI: fica permitido por domínio na CSP.

### 4.3 CSP
Os scripts do arranque são ficheiros da própria origem (`public/arranque-tema.js`, `public/arranque.js`) e entram por `'self'`. O único script inline que sobra é o do Angular para o CSS crítico, que entra por hash. O `scripts/csp.mjs` converte CRLF em LF antes de calcular os hashes, tal como o browser, e grava o ficheiro assim. Confirma também que cada hash bate certo.

**Incidente do APK 1.5.0:** a app ficava presa no loading. O `index.html` foi compilado com CRLF, porque o git do Windows tem `core.autocrlf=true`. Os hashes não batiam, a CSP bloqueava os scripts do loading (incluindo o timeout de 8 s) e o ecrã nunca saía. A correção tem três partes: scripts em ficheiros, normalização no `csp.mjs` e `.gitattributes` com `*.html eol=lf`. O teste `e2e/arranque.mjs` (cenário CRLF) falha com o `csp.mjs` antigo.

`style-src 'unsafe-inline'` continua necessário porque o Ionic e o Angular criam `<style>` e atributos `style` em tempo de execução (animações, componentes com shadow DOM). Sem isto a app aparece sem estilos.

Política: `default-src 'self'`; `script-src 'self'` + hash + `https://apis.google.com`; `style-src 'self' 'unsafe-inline'` (o Ionic e o Angular injetam estilos); `img-src 'self' data: blob: https:`; `connect-src` só Firebase, GitHub API e o próprio site; `frame-src` só `*.firebaseapp.com` e Google; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`. O teste `e2e:seguranca` confirma zero violações.

### 4.4 Service worker
O `ngsw-config.json` só guarda em cache a app, `data/**` e as imagens dos produtos (tudo público). Pedidos ao Firestore e à autenticação nunca passam pela cache.

### 4.5 localStorage
Guarda definições, listas sem conta, a última versão vista e o estado do aviso de atualização. Não guarda tokens nem localização (o Firebase Auth usa IndexedDB, e isso é apagado ao sair). Testado em `e2e:seguranca`.

### 4.6 Localização
Só é pedida quando se toca em "Perto de mim". Fica em memória, arredondada, enquanto a app está aberta. Não vai para o Firestore, para o localStorage, para o repositório nem para nenhum servidor: o cálculo das distâncias é feito no telemóvel. Em Conta há uma secção "Privacidade" a explicar isto.

### 4.7 Dependências
`npm audit` antes e depois: **0 vulnerabilidades no que vai para a app** (`--omit=dev`). Há 7 moderadas em `firebase-tools` (só usado para os emuladores nos testes); a correção proposta pelo npm é voltar à versão 13, que é pior. Fica assim e o Dependabot avisa quando houver versão corrigida.

### 4.8 Testes das regras e Java
`npm run test:rules` arranca o emulador do Firestore, que precisa de Java. O script procura sozinho o Java do Android Studio (`C:\Program Files\Android\Android Studio\jbr`). Se o Android Studio estiver noutro sítio:

```powershell
$env:JAVA_HOME = "D:\Android Studio\jbr"
npm run test:rules
```

### 4.9 Arranque à prova de falhas
- O loading (`arranque.js`) não depende do Angular. Se o Angular arrancar, sai no máximo 3 s depois, mesmo sem sessão, Firestore, GitHub ou folhetos: o resto aparece quando chegar.
- Se aos 8 s a app não tiver arrancado (ou se o `main.ts` avisar que falhou), mostra "Algo correu mal ao abrir a app" com três botões:
  - **Tentar outra vez**;
  - **Limpar dados locais e tentar**: apaga o service worker, as caches e as chaves de cache. Mantém as listas, as definições e a sessão;
  - **Copiar o erro**.
- Os erros são guardados desde o primeiro instante (`arranque-tema.js`), já mascarados: sem emails, tokens nem coordenadas.
- O splash nativo sai sempre ao fim de 4 s (`launchAutoHide`), mesmo que o JS falhe.

### 4.10 Ver a consola do telemóvel (Windows)
1. No telemóvel: Definições › Acerca do telefone › Informações de software › toca 7 vezes em "Número de compilação". Depois, em Opções de programador, liga a **Depuração USB**. Liga o cabo e aceita "Permitir depuração USB".
2. Gera um APK de diagnóstico, igual ao de release mas com a consola ligada, e instala-o por cima (os dados ficam):
   ```powershell
   $env:CESTO_WEBVIEW_DEBUG = '1'; $env:CESTO_DATA_URL = 'https://konhake.github.io/cesto/data/'; npm run android:apk
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r dist\cesto.apk
   Remove-Item Env:CESTO_WEBVIEW_DEBUG
   ```
3. Abre a app. No Chrome do PC vai a `chrome://inspect/#devices`: aparece "Cesto". Carrega em **inspect** e vê a Consola (violações de CSP: "Refused to execute…").
4. Erros nativos (Java):
   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" logcat -c
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" logcat | Select-String -Pattern 'chromium|Capacitor|Console|AndroidRuntime|FATAL'
   ```
5. Depois volta a gerar o APK normal (sem `CESTO_WEBVIEW_DEBUG`). Nunca publiques o APK de diagnóstico.

---

## 5. Para fazeres na consola (passos numerados)

### 5.1 Publicar as regras novas do Firestore (obrigatório)
1. Abre https://console.firebase.google.com → o projeto do Cesto → **Firestore Database** → **Regras**.
2. Apaga o conteúdo e cola o ficheiro `firestore.rules` inteiro.
3. Carrega em **Publicar**.
   (Em alternativa, com o Firebase CLI: `npx firebase deploy --only firestore:rules`.)

### 5.2 Restringir a chave do Firebase (recomendado)
A `apiKey` web do Firebase não é segredo (vai em todas as apps web), mas convém limitá-la:
1. Abre https://console.cloud.google.com → escolhe o projeto do Cesto → **APIs e serviços** → **Credenciais**.
2. Abre a chave **Browser key (auto created by Firebase)**.
3. Em **Restrições de aplicações**, escolhe **Referenciadores HTTP** e adiciona:
   - `https://konhake.github.io/*`
   - `http://localhost:*`
4. Em **Restrições de API**, escolhe **Restringir chave** e marca só:
   - Identity Toolkit API
   - Token Service API
   - Cloud Firestore API
5. Guarda. Espera 5 minutos e testa o login na web.
6. A app Android usa a chave do `google-services.json` (chave "Android key"): não lhe mexas, ou restringe-a só a **Apps Android** com o pacote `pt.cesto.app` e a impressão digital SHA-1 da tua keystore.

### 5.3 Fechar o alerta de "secret scanning" do GitHub
1. No GitHub: repositório `cesto` → **Security** → **Secret scanning**.
2. Abre o alerta da "Google API Key".
3. **Close as** → **False positive** (ou "Used in tests" se não aparecer), com o comentário:
   "Chave web do Firebase: é pública por design e está restringida por referenciador e por API na Google Cloud. Ver docs/seguranca.md."

### 5.4 Ligar as proteções do GitHub
1. Repositório → **Settings** → **Code security** (em alguns ecrãs: "Code security and analysis").
2. Liga **Dependabot alerts** e **Dependabot security updates**. O `dependabot.yml` já trata das atualizações de versão.
3. Liga **Secret scanning** e **Push protection**. A push protection bloqueia um `git push` com uma chave verdadeira.

### 5.5 Guardar a keystore em dois sítios
Sem `android/cesto.keystore` não se consegue publicar uma atualização que instale por cima da app atual.
1. Copia `android/cesto.keystore` e `android/keystore.properties` para uma pen ou um disco externo.
2. Guarda uma segunda cópia num sítio privado: um cofre do gestor de palavras-passe ou uma pasta pessoal na cloud.
3. Nunca os ponhas no repositório (o `.gitignore` já os bloqueia).

---

## 6. Riscos que ficam (para decidir)

| Risco | Porque fica | O que se pode fazer |
|---|---|---|
| Sem limite de tentativas de código de convite no servidor | O plano Spark não tem Cloud Functions; as regras não contam tentativas | 8 caracteres sem ambíguos dão ~1 bilião de combinações; o convite expira em 24 h e tem no máximo 5 usos |
| Sem número máximo de listas ou itens por pessoa | As regras não contam documentos | Os tamanhos estão limitados; quem abusasse teria de estar autenticado e com email confirmado |
| `textList` (equivalentes, filtros) só valida o tipo do 1.º elemento | Limite das regras (não há ciclos) | O tamanho total da lista está limitado (50) |
| CSP com `'unsafe-inline'` nos estilos | O Ionic e o Angular injetam estilos | Os scripts continuam fechados por hash, que é o que importa |
| Com uma WebView muito desatualizada, a ponte do Capacitor entra como script inline | Comportamento do Capacitor | A app pede Android 8+ e a WebView atualiza-se pela Play Store; com a WebView atual usa-se o método novo, fora da CSP |
| 7 vulnerabilidades moderadas em `firebase-tools` | Só nos testes locais; nunca chega à app | Dependabot |
| Mudar o email da conta não existe | Não foi pedido; evita trocas de email sem confirmação | Se for preciso: apagar a conta e criar outra |
| A chave web do Firebase está no repositório | É pública por design | Restringir (5.2) |

---

## 7. Como verificar

```text
npm run test:rules           # 42 testes das regras (emulador)
npx vitest run --config vitest.logic.config.mts   # lógica partilhada
npm run e2e:seguranca        # CSP, referrer, palavra-passe, reset neutro, localStorage, SW
npm run e2e:contas           # contas e família com emuladores (email confirmado, reauth, apagar conta)
npm run validate:data        # valida public/data/*.json
gitleaks git .               # segredos no histórico (só os 2 falsos positivos, ignorados)
```

## Como voltar atrás

```text
git reset --hard backup-antes-seguranca-update
```

A tag e o ramo `backup-antes-seguranca-update` também estão no GitHub. Se as regras novas já estiverem publicadas, volta a colar as antigas na consola (`git show backup-antes-seguranca-update:firestore.rules`).
