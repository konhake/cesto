import { passwordProblem, redact } from './security';

/** Mensagens curtas, em PT-PT, para os erros do Firebase Auth/Firestore. */
const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Email ou palavra-passe errados.',
  'auth/wrong-password': 'Email ou palavra-passe errados.',
  'auth/user-not-found': 'Email ou palavra-passe errados.',
  'auth/invalid-email': 'Este email não parece válido.',
  'auth/missing-email': 'Escreve o teu email.',
  'auth/missing-password': 'Escreve a palavra-passe.',
  'auth/email-already-in-use': 'Já existe uma conta com este email. Experimenta entrar.',
  'auth/weak-password': 'A palavra-passe precisa de pelo menos 10 caracteres.',
  'auth/password-does-not-meet-requirements': 'A palavra-passe precisa de pelo menos 10 caracteres.',
  'auth/too-many-requests': 'Demasiadas tentativas. Espera um pouco e tenta outra vez.',
  'auth/network-request-failed': 'Sem ligação à internet. Verifica a rede e tenta outra vez.',
  'auth/unauthorized-domain': 'Este endereço não está autorizado no Firebase.',
  'auth/popup-blocked': 'O browser bloqueou a janela do Google. Permite janelas para este site.',
  'auth/requires-recent-login': 'Por segurança, confirma outra vez quem és antes de fazer isto.',
  'auth/account-exists-with-different-credential': 'Este email já tem conta com outro método. Entra com email e palavra-passe.',
  'auth/user-disabled': 'Esta conta foi desativada.',
  'auth/operation-not-allowed': 'Este método de entrada não está ativo no Firebase.',
  'auth/configuration-not-found': 'Este método de entrada não está ativo no Firebase.',
  'permission-denied': 'Sem permissão para isto. Se saíste do plano familiar, a lista já não é tua.',
  unavailable: 'Sem ligação. As alterações ficam guardadas e seguem quando houver rede.',
};

export type AuthMethod = 'google' | 'email';

/** O que a app sabe de um erro de entrada: o código real (para diagnóstico) e o que dizer à pessoa. */
export interface AuthErrorInfo {
  /** Código do Firebase (ex.: auth/unauthorized-domain) ou do plugin nativo; '' se não houver. */
  code: string;
  /** Mensagem técnica original, para copiar em "Detalhes técnicos". */
  detail: string;
  /** Frase curta para a pessoa; null quando foi ela a cancelar (não se mostra nada). */
  message: string | null;
}

export const GENERIC_ERROR = 'Algo correu mal. Tenta outra vez.';
export const NATIVE_CONFIG_ERROR = 'O login Google não está configurado nesta app: falta o google-services.json ou o SHA-1 na consola do Firebase.';
export const NATIVE_NO_ACCOUNT = 'Não há nenhuma conta Google disponível neste telemóvel, ou falta o SHA-1 na consola do Firebase.';

/** Erros que a própria pessoa causou ao fechar/cancelar: cancelar em silêncio. */
const SILENT = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled', 'cancelled']);

/** Só no Google: mensagens mais concretas do que as gerais. */
const GOOGLE_MESSAGES: Record<string, string> = {
  'auth/unauthorized-domain': 'Este endereço não está autorizado no Firebase (Authentication → Definições → Domínios autorizados).',
  'auth/operation-not-allowed': 'O login Google não está ativado no Firebase.',
  'auth/configuration-not-found': 'O login Google não está ativado no Firebase.',
  'auth/popup-blocked': 'O browser bloqueou a janela do Google. Permite janelas para este site e tenta outra vez.',
};

// O plugin nativo (@capacitor-firebase/authentication) devolve mensagens do Android, sem códigos do Firebase.
const NATIVE_CONFIG = /FirebaseApp is not initialized|Default FirebaseApp|default_web_client_id|google-services|DEVELOPER_ERROR|Developer console is not set up|ApiException: ?10\b|\[10\]|\b28444\b|server ?client ?id|invalid audience/i;
const NATIVE_NO_CREDENTIAL = /No credentials available|NoCredentialException/i;
const CANCELLED = /cancel/i;

export function describeAuthError(e: unknown, opts: { method?: AuthMethod; native?: boolean } = {}): AuthErrorInfo {
  const code = String((e as { code?: unknown } | null)?.code ?? '');
  const detail = String((e as { message?: unknown } | null)?.message ?? (typeof e === 'string' ? e : ''));
  const info = (message: string | null): AuthErrorInfo => ({ code, detail, message });
  const both = `${code} ${detail}`;

  if (SILENT.has(code)) return info(null);
  if (opts.method === 'google' && GOOGLE_MESSAGES[code]) return info(GOOGLE_MESSAGES[code]!);
  if (MESSAGES[code]) return info(MESSAGES[code]!);
  if (opts.native) {
    if (NATIVE_CONFIG.test(both)) return info(NATIVE_CONFIG_ERROR);
    if (NATIVE_NO_CREDENTIAL.test(both)) return info(NATIVE_NO_ACCOUNT);
    if (/network|internet|timeout|unreachable/i.test(both)) return info(MESSAGES['auth/network-request-failed']!);
  }
  if (CANCELLED.test(both)) return info(null);
  return info(GENERIC_ERROR);
}

/** Mensagem curta para mostrar (os cancelamentos dão uma frase neutra, para contextos sem silêncio). */
export function authMessage(e: unknown): string {
  return describeAuthError(e).message ?? 'Cancelado.';
}

/** Texto para copiar: código, mensagem original, onde e quando. */
export function technicalReport(i: AuthErrorInfo, where: string, at: Date = new Date()): string {
  // sem emails, tokens, uids nem localização: a pessoa pode copiar e enviar isto
  return redact([`código: ${i.code || '(sem código)'}`, `mensagem: ${i.detail || '(vazia)'}`, `onde: ${where}`, `quando: ${at.toISOString()}`].join('\n'));
}

/** Validação antes de chamar o Firebase (para não deixar botões mudos). */
export function checkSignUp(name: string, email: string, password: string): string | null {
  if (!name.trim()) return 'Escreve o teu nome.';
  return checkSignIn(email, password) ?? passwordProblem(password, { email, name });
}

export function checkSignIn(email: string, password: string): string | null {
  if (!email.trim()) return 'Escreve o teu email.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Este email não parece válido.';
  if (!password) return 'Escreve a palavra-passe.';
  return null;
}
