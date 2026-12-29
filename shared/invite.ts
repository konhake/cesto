/**
 * Códigos de convite do plano familiar: 8 caracteres, sem os que se confundem (O/0, I/1).
 * 32^8 ≈ 1,1×10^12 códigos possíveis: adivinhar um convite ativo (24 h, poucos usos) não é viável.
 * As regras do Firestore só deixam criar este formato: ^[A-HJ-NP-Z2-9]{8}$
 * Os códigos antigos (6 caracteres) ainda são aceites ao entrar, até expirarem.
 */
export const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVITE_LENGTH = 8;
export const INVITE_HOURS = 24;
/** Quantas pessoas podem entrar com o mesmo código. */
export const INVITE_MAX_USES = 5;
const VALID = /^(?:[A-HJ-NP-Z2-9]{8}|[A-HJ-NP-Z2-9]{6})$/;

/** Gera um código. `random` devolve inteiros aleatórios (por defeito, crypto). */
export function generateInviteCode(random: (n: number) => Uint32Array = cryptoRandom): string {
  const r = random(INVITE_LENGTH);
  let out = '';
  // 2^32 é múltiplo de 32: o resto não favorece nenhum carácter
  for (let i = 0; i < INVITE_LENGTH; i++) out += INVITE_ALPHABET[r[i]! % INVITE_ALPHABET.length];
  return out;
}

function cryptoRandom(n: number): Uint32Array {
  return crypto.getRandomValues(new Uint32Array(n));
}

/**
 * Limpa o que a pessoa escreveu ou colou: maiúsculas, sem espaços/hífenes, e aceita
 * o link completo ("…/#/convite/ABC234"). Troca O→0? Não: nem O nem 0 existem no alfabeto,
 * por isso um "O" ou "0" escrito por engano dá código inválido, com mensagem clara.
 */
export function normalizeInviteCode(input: string): string {
  const fromLink = /convite\/([A-Za-z0-9-\s]+)/.exec(input)?.[1] ?? input;
  return fromLink.toUpperCase().replace(/[\s-]/g, '');
}

export function isValidInviteCode(code: string): boolean {
  return VALID.test(code);
}

export interface InviteInfo {
  familyId: string;
  familyName: string;
  ownerName: string;
  expiresAt: number; // ms desde 1970
  revoked: boolean;
  /** Convites antigos não têm: contam como 5 e 0. */
  maxUses?: number;
  uses?: number;
}

export type InviteCheck = { ok: true } | { ok: false; reason: string };

/** Mensagem curta para quem tenta usar o convite. */
export function checkInvite(inv: InviteInfo | null, now: number, opts: { alreadyIn?: string | null; memberCount?: number; maxMembers?: number } = {}): InviteCheck {
  if (!inv) return { ok: false, reason: 'Este código não existe. Confirma as letras e os números.' };
  if (inv.revoked) return { ok: false, reason: 'Este convite foi cancelado. Pede um código novo.' };
  if (inv.expiresAt <= now) return { ok: false, reason: 'Este convite expirou (dura 24 horas). Pede um código novo.' };
  if ((inv.uses ?? 0) >= (inv.maxUses ?? INVITE_MAX_USES)) return { ok: false, reason: 'Este convite já foi usado o número máximo de vezes. Pede um código novo.' };
  if (opts.alreadyIn && opts.alreadyIn === inv.familyId) return { ok: false, reason: 'Já estás neste plano familiar.' };
  if (opts.alreadyIn) return { ok: false, reason: 'Já estás noutro plano familiar. Sai primeiro desse plano.' };
  if (opts.memberCount != null && opts.maxMembers != null && opts.memberCount >= opts.maxMembers) {
    return { ok: false, reason: `Este plano já tem ${opts.maxMembers} pessoas, o máximo.` };
  }
  return { ok: true };
}

export function inviteLink(base: string, code: string): string {
  return `${base.replace(/#.*$/, '').replace(/\/?$/, '/')}#/convite/${code}`;
}

/** "expira às 14:30 de 20/12" */
export function expiresLabel(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `expira às ${p(d.getHours())}:${p(d.getMinutes())} de ${p(d.getDate())}/${p(d.getMonth() + 1)}`;
}
