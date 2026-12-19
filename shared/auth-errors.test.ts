import { describe, expect, it } from 'vitest';
import { GENERIC_ERROR, NATIVE_CONFIG_ERROR, NATIVE_NO_ACCOUNT, authMessage, describeAuthError, technicalReport } from './auth-errors';

const google = { method: 'google' as const };
const android = { method: 'google' as const, native: true };

describe('erros do login: código real → mensagem curta', () => {
  it('guarda sempre o código e a mensagem originais', () => {
    const i = describeAuthError({ code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' }, google);
    expect(i.code).toBe('auth/unauthorized-domain');
    expect(i.detail).toBe('Firebase: Error (auth/unauthorized-domain).');
    expect(i.message).toContain('não está autorizado no Firebase');
  });

  it('domínio não autorizado, popup bloqueado, Google desativado, sem rede', () => {
    expect(describeAuthError({ code: 'auth/unauthorized-domain' }, google).message).toMatch(/^Este endereço não está autorizado no Firebase/);
    expect(describeAuthError({ code: 'auth/popup-blocked' }, google).message).toContain('bloqueou a janela do Google');
    expect(describeAuthError({ code: 'auth/operation-not-allowed' }, google).message).toBe('O login Google não está ativado no Firebase.');
    expect(describeAuthError({ code: 'auth/network-request-failed' }, google).message).toContain('Sem ligação à internet');
  });

  it('fechar a janela ou cancelar não é erro: silêncio (message null)', () => {
    expect(describeAuthError({ code: 'auth/popup-closed-by-user' }, google).message).toBeNull();
    expect(describeAuthError({ code: 'auth/cancelled-popup-request' }, google).message).toBeNull();
    expect(describeAuthError({ code: 'cancelled' }, android).message).toBeNull();
    expect(describeAuthError({ message: 'The user canceled the sign-in flow.' }, android).message).toBeNull();
    expect(describeAuthError({ message: 'androidx.credentials.exceptions.GetCredentialCancellationException: activity is cancelled by the user.' }, android).message).toBeNull();
  });

  it('Android: falta google-services.json ou SHA-1', () => {
    for (const message of [
      'Default FirebaseApp is not initialized in this process pt.cesto.app. Make sure to call FirebaseApp.initializeApp(Context) first.',
      'String resource ID #0x0 default_web_client_id not found',
      'com.google.android.gms.common.api.ApiException: 10: ',
      '[28444] Developer console is not set up correctly.',
      'DEVELOPER_ERROR',
    ]) {
      expect(describeAuthError({ message }, android).message, message).toBe(NATIVE_CONFIG_ERROR);
    }
    expect(NATIVE_CONFIG_ERROR).toContain('google-services.json');
    expect(NATIVE_CONFIG_ERROR).toContain('SHA-1');
  });

  it('Android: sem conta Google disponível', () => {
    expect(describeAuthError({ message: 'androidx.credentials.exceptions.NoCredentialException: No credentials available' }, android).message).toBe(NATIVE_NO_ACCOUNT);
  });

  it('padrões do Android só contam na app nativa', () => {
    expect(describeAuthError({ message: 'DEVELOPER_ERROR' }, google).message).toBe(GENERIC_ERROR);
  });

  it('desconhecido: mensagem geral, mas o código fica para o diagnóstico', () => {
    const i = describeAuthError({ code: 'auth/internal-error', message: 'boom' }, google);
    expect(i).toEqual({ code: 'auth/internal-error', detail: 'boom', message: GENERIC_ERROR });
    expect(describeAuthError(null).message).toBe(GENERIC_ERROR);
    expect(describeAuthError('texto solto').detail).toBe('texto solto');
  });

  it('email/palavra-passe mantém as mensagens próprias', () => {
    expect(describeAuthError({ code: 'auth/operation-not-allowed' }, { method: 'email' }).message).toBe('Este método de entrada não está ativo no Firebase.');
    expect(authMessage({ code: 'auth/invalid-credential' })).toBe('Email ou palavra-passe errados.');
  });

  it('relatório técnico para copiar', () => {
    const r = technicalReport({ code: 'auth/popup-blocked', detail: 'x', message: 'y' }, 'web', new Date('2026-12-19T10:00:00Z'));
    expect(r).toBe('código: auth/popup-blocked\nmensagem: x\nonde: web\nquando: 2026-12-19T10:00:00.000Z');
    expect(technicalReport({ code: '', detail: '', message: null }, 'android')).toContain('(sem código)');
  });
});
