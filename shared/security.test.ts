import { describe, expect, it } from 'vitest';
import { hostIs, passwordProblem, redact, safeUrl } from './security';

describe('safeUrl', () => {
  it('só https (http só se pedido); nada de javascript:, data: ou credenciais', () => {
    expect(safeUrl('https://www.dgeg.gov.pt/x')).toBe('https://www.dgeg.gov.pt/x');
    expect(safeUrl('http://exemplo.test/')).toBeNull();
    expect(safeUrl('http://exemplo.test/', { allowHttp: true })).toBe('http://exemplo.test/');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('JaVaScRiPt:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,<script>x</script>')).toBeNull();
    expect(safeUrl('https://user:pass@exemplo.test/')).toBeNull();
    expect(safeUrl('/relativo')).toBeNull();
    expect(safeUrl(42)).toBeNull();
    expect(safeUrl(`https://exemplo.test/${'a'.repeat(3000)}`)).toBeNull();
  });
  it('hostIs aceita o domínio e subdomínios, não imitações', () => {
    expect(hostIs('https://github.com/konhake/cesto', 'github.com')).toBe(true);
    expect(hostIs('https://objects.githubusercontent.com/x', 'githubusercontent.com')).toBe(true);
    expect(hostIs('https://github.com.evil.test/x', 'github.com')).toBe(false);
    expect(hostIs('https://evilgithub.com/x', 'github.com')).toBe(false);
  });
});

describe('redact (Diagnóstico)', () => {
  it('esconde emails, tokens, chaves, uids e coordenadas', () => {
    // token e chave falsos montados aqui, para os detetores de segredos não os confundirem com reais
    const jwt = ['eyJ' + 'hbGciOiJIUzI1NiJ9', 'eyJ' + 'zdWIiOiJ0ZXN0ZSJ9', 'ZmFrZS1hc3NpbmF0dXJh'].join('.');
    const key = 'AI' + 'za' + 'Sy' + 'X'.repeat(30);
    const r = redact(`erro para ana.silva@example.com uid=AbCdEf1234567890GhIjKlMnOp tok ${jwt} key ${key} em 38.72231, -9.13932`);
    expect(r).not.toContain('ana.silva@');
    expect(r).toContain('a•••@example.com');
    expect(r).not.toContain('AbCdEf1234567890GhIjKlMnOp');
    expect(r).toContain('AbCd•••');
    expect(r).toContain('[token oculto]');
    expect(r).toContain('[chave oculta]');
    expect(r).toContain('[localização oculta]');
  });
  it('mantém os códigos de erro legíveis', () => {
    expect(redact('código: auth/unauthorized-domain\nmensagem: Firebase: Error (auth/unauthorized-domain).')).toBe(
      'código: auth/unauthorized-domain\nmensagem: Firebase: Error (auth/unauthorized-domain).',
    );
  });
});

describe('passwordProblem', () => {
  it('pelo menos 10 caracteres', () => {
    expect(passwordProblem('curta')).toContain('10 caracteres');
    expect(passwordProblem('abcde fgh')).toContain('10 caracteres');
  });
  it('recusa as óbvias', () => {
    for (const p of ['1234567890', 'aaaaaaaaaa', 'password123', 'qwertyuiop', 'abcdefghij', '12345678901', 'Benfica2026', 'cesto12345']) {
      expect(passwordProblem(p), p).toContain('fácil de adivinhar');
    }
  });
  it('recusa o nome ou o email', () => {
    expect(passwordProblem('anasilva2026', { email: 'anasilva@example.com' })).toContain('nome ou email');
    expect(passwordProblem('Joaquina!!1', { name: 'Joaquina' })).toContain('nome ou email');
  });
  it('aceita frases e misturas', () => {
    expect(passwordProblem('cebola azul no telhado')).toBeNull();
    expect(passwordProblem('Kiwi-Pao-Leite-77')).toBeNull();
    expect(passwordProblem('ana gosta de figos', { name: 'Ana' })).toBeNull();
  });
});
