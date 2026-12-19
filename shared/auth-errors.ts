/** Mensagens curtas, em PT-PT, para os erros do Firebase Auth/Firestore. */
const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Email ou palavra-passe errados.',
  'auth/wrong-password': 'Email ou palavra-passe errados.',
  'auth/user-not-found': 'Email ou palavra-passe errados.',
  'auth/invalid-email': 'Este email não parece válido.',
  'auth/missing-email': 'Escreve o teu email.',
  'auth/missing-password': 'Escreve a palavra-passe.',
  'auth/email-already-in-use': 'Já existe uma conta com este email. Experimenta entrar.',
  'auth/weak-password': 'A palavra-passe precisa de pelo menos 6 caracteres.',
  'auth/too-many-requests': 'Demasiadas tentativas. Espera um pouco e tenta outra vez.',
  'auth/network-request-failed': 'Sem ligação à internet. Tenta outra vez.',
  'auth/popup-closed-by-user': 'A janela do Google foi fechada antes de terminar.',
  'auth/cancelled-popup-request': 'A janela do Google foi fechada antes de terminar.',
  'auth/popup-blocked': 'O browser bloqueou a janela do Google. Permite janelas para este site.',
  'auth/requires-recent-login': 'Por segurança, sai e volta a entrar antes de fazer isto.',
  'auth/account-exists-with-different-credential': 'Este email já tem conta com outro método. Entra com email e palavra-passe.',
  'auth/user-disabled': 'Esta conta foi desativada.',
  'auth/operation-not-allowed': 'Este método de entrada não está ativo no Firebase.',
  'auth/configuration-not-found': 'Este método de entrada não está ativo no Firebase.',
  'permission-denied': 'Sem permissão para isto. Se saíste do plano familiar, a lista já não é tua.',
  unavailable: 'Sem ligação. As alterações ficam guardadas e seguem quando houver rede.',
};

export function authMessage(e: unknown): string {
  const code = (e as { code?: string } | null)?.code ?? '';
  const msg = (e as { message?: string } | null)?.message ?? '';
  if (MESSAGES[code]) return MESSAGES[code]!;
  // o plugin nativo do Google devolve mensagens próprias
  if (/cancel/i.test(code) || /cancel/i.test(msg)) return 'Entrada com o Google cancelada.';
  return 'Algo correu mal. Tenta outra vez.';
}

/** Validação antes de chamar o Firebase (para não deixar botões mudos). */
export function checkSignUp(name: string, email: string, password: string): string | null {
  if (!name.trim()) return 'Escreve o teu nome.';
  return checkSignIn(email, password) ?? (password.length < 6 ? 'A palavra-passe precisa de pelo menos 6 caracteres.' : null);
}

export function checkSignIn(email: string, password: string): string | null {
  if (!email.trim()) return 'Escreve o teu email.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Este email não parece válido.';
  if (!password) return 'Escreve a palavra-passe.';
  return null;
}
