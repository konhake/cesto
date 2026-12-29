/**
 * Pequenas defesas partilhadas pela app e pelo pipeline de dados:
 * URLs seguros, texto sem dados pessoais para o Diagnóstico e regras da palavra-passe.
 */

/** Devolve o URL normalizado se for https (ou http, se permitido); senão null. Nada de javascript:, data:, etc. */
export function safeUrl(raw: unknown, opts: { allowHttp?: boolean } = {}): string | null {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && !(opts.allowHttp && u.protocol === 'http:')) return null;
  if (u.username || u.password) return null;
  return u.href;
}

/** O URL pertence a este anfitrião (ou a um subdomínio dele)? */
export function hostIs(url: string, host: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === host || h.endsWith(`.${host}`);
  } catch {
    return false;
  }
}

/**
 * Tira de um texto técnico o que identifica alguém: emails, tokens/chaves longas, ids de
 * utilizador e coordenadas. Usado no Diagnóstico (que a pessoa pode copiar e enviar).
 */
export function redact(text: string): string {
  return (
    text
      // emails → a•••@example.com (fica a 1.ª letra e o domínio, que ajuda a perceber o erro)
      .replace(/([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, '$1•••@$2')
      // JWT (3 partes base64url)
      .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[token oculto]')
      // chaves Google (AIza…)
      .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[chave oculta]')
      // coordenadas "38.7223, -9.1393"
      .replace(/-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, '[localização oculta]')
      // ids longos (uid do Firebase tem 28) → primeiros 4 + •••
      .replace(/\b(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])([A-Za-z0-9]{4})[A-Za-z0-9]{16,}\b/g, '$1•••')
  );
}

export const PASSWORD_MIN = 10;

const OBVIOUS = [
  '1234567890', '0123456789', '0987654321', 'qwertyuiop', 'asdfghjkl', 'password', 'passw0rd', 'palavrapasse',
  'iloveyou', 'abcdefghij', 'abc123', 'qwerty', 'cesto', 'benfica', 'sporting', 'portugal', 'lisboa', 'porto',
  'admin', 'welcome', 'letmein', 'futebol', 'amor', 'segredo',
];

/** Mensagem curta se a palavra-passe não serve; null se serve. */
export function passwordProblem(pw: string, ctx: { email?: string; name?: string } = {}): string | null {
  if (pw.length < PASSWORD_MIN) return `A palavra-passe precisa de pelo menos ${PASSWORD_MIN} caracteres.`;
  const low = pw.toLowerCase();
  if (/^(.)\1+$/.test(pw)) return 'Essa palavra-passe é fácil de adivinhar. Usa uma frase ou mistura palavras.';
  const core = low.replace(/[^a-z0-9]/g, '').replace(/\d+$/, '').replace(/^\d+/, '');
  if (OBVIOUS.some((o) => low.includes(o) && low.replace(o, '').replace(/[^a-z]/g, '').length < 4)) {
    return 'Essa palavra-passe é fácil de adivinhar. Usa uma frase ou mistura palavras.';
  }
  if (/^\d+$/.test(pw) || isSequence(low)) return 'Essa palavra-passe é fácil de adivinhar. Usa uma frase ou mistura palavras.';
  const user = (ctx.email ?? '').toLowerCase().split('@')[0]!.replace(/[^a-z0-9]/g, '');
  const name = (ctx.name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const w of [user, name]) {
    if (w.length >= 3 && (core === w || core.replace(w, '').length < 4)) return 'Não uses o teu nome ou email na palavra-passe.';
  }
  return null;
}

function isSequence(s: string): boolean {
  if (s.length < 6) return false;
  let up = true;
  let down = true;
  for (let i = 1; i < s.length; i++) {
    const d = s.charCodeAt(i) - s.charCodeAt(i - 1);
    if (d !== 1) up = false;
    if (d !== -1) down = false;
  }
  return up || down;
}
