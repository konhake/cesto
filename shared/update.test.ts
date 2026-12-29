import { describe, expect, it } from 'vitest';
import { bannerFor, compareVersions, isAllowedApkUrl, isAllowedRedirect, isNewer, parseSha256File, parseVersion, readRelease, shouldCheck, summarize } from './update';

describe('versões (semver)', () => {
  it('1.9.0 < 1.10.0 (número, não texto)', () => {
    expect(compareVersions('1.9.0', '1.10.0')).toBeLessThan(0);
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compareVersions('2.0.0', '1.99.99')).toBeGreaterThan(0);
  });
  it('iguais e "v" inicial', () => {
    expect(compareVersions('1.4.0', '1.4.0')).toBe(0);
    expect(compareVersions('v1.4.0', '1.4.0')).toBe(0);
    expect(compareVersions('1.4', '1.4.0')).toBe(0);
    expect(isNewer('v1.5.0', '1.4.0')).toBe(true);
    expect(isNewer('1.4.0', 'v1.4.0')).toBe(false);
    expect(isNewer('1.3.9', '1.4.0')).toBe(false);
  });
  it('pré-versões: menores que a final e ordenadas', () => {
    expect(compareVersions('1.5.0-beta.1', '1.5.0')).toBeLessThan(0);
    expect(compareVersions('1.5.0', '1.5.0-rc.1')).toBeGreaterThan(0);
    expect(compareVersions('1.5.0-beta.2', '1.5.0-beta.10')).toBeLessThan(0);
    expect(compareVersions('1.5.0-alpha', '1.5.0-beta')).toBeLessThan(0);
    expect(compareVersions('1.5.0-1', '1.5.0-alpha')).toBeLessThan(0);
    expect(isNewer('1.5.0-beta.1', '1.4.0')).toBe(true);
  });
  it('lixo não é versão (e nunca dispara aviso)', () => {
    expect(parseVersion('banana')).toBeNull();
    expect(parseVersion('')).toBeNull();
    expect(isNewer('banana', '1.0.0')).toBe(false);
    expect(isNewer('9.9.9', 'banana')).toBe(false);
  });
});

describe('quando consultar', () => {
  const H = 3600_000;
  it('no máximo uma vez a cada 6 horas', () => {
    expect(shouldCheck(null, 0)).toBe(true);
    expect(shouldCheck(0, 5 * H)).toBe(false);
    expect(shouldCheck(0, 6 * H)).toBe(true);
    expect(shouldCheck(10 * H, 5 * H)).toBe(true); // relógio voltou atrás
    expect(shouldCheck(NaN, 0)).toBe(true);
  });
});

describe('"Mais tarde" por versão', () => {
  const rel = { version: '1.5.0', summary: '', notes: '', pageUrl: '', apkUrl: null, shaUrl: null, publishedAt: null };
  it('esconde só a versão adiada; volta a aparecer com a seguinte', () => {
    expect(bannerFor(rel, '1.4.0', null)).toBe(rel);
    expect(bannerFor(rel, '1.4.0', '1.5.0')).toBeNull();
    expect(bannerFor({ ...rel, version: '1.6.0' }, '1.4.0', '1.5.0')).not.toBeNull();
    expect(bannerFor(rel, '1.5.0', null)).toBeNull();
    expect(bannerFor(rel, null, null)).toBeNull();
    expect(bannerFor(null, '1.4.0', null)).toBeNull();
  });
});

describe('URL permitido para o APK', () => {
  it('só as Releases deste repositório, por https', () => {
    expect(isAllowedApkUrl('https://github.com/konhake/cesto/releases/download/v1.5.0/cesto.apk')).toBe(true);
    expect(isAllowedApkUrl('https://github.com/konhake/cesto/releases/download/v1.5.0-beta.1/cesto.apk')).toBe(true);
    expect(isAllowedApkUrl('http://github.com/konhake/cesto/releases/download/v1.5.0/cesto.apk')).toBe(false);
    expect(isAllowedApkUrl('https://github.com/outro/cesto/releases/download/v1.5.0/cesto.apk')).toBe(false);
    expect(isAllowedApkUrl('https://github.com/konhake/cesto/releases/download/v1.5.0/malware.apk')).toBe(false);
    expect(isAllowedApkUrl('https://github.com.evil.test/konhake/cesto/releases/download/v1.5.0/cesto.apk')).toBe(false);
    expect(isAllowedApkUrl('https://user@github.com/konhake/cesto/releases/download/v1.5.0/cesto.apk')).toBe(false);
    expect(isAllowedApkUrl('https://github.com/konhake/cesto/releases/download/v1.5.0/../../x/cesto.apk')).toBe(false);
    expect(isAllowedApkUrl('https://github.com:8443/konhake/cesto/releases/download/v1.5.0/cesto.apk')).toBe(false);
  });
  it('redirecionamentos só para o armazenamento do GitHub', () => {
    expect(isAllowedRedirect('https://objects.githubusercontent.com/github-production-release-asset/x')).toBe(true);
    expect(isAllowedRedirect('https://release-assets.githubusercontent.com/x')).toBe(true);
    expect(isAllowedRedirect('http://objects.githubusercontent.com/x')).toBe(false);
    expect(isAllowedRedirect('https://evil.test/x')).toBe(false);
  });
});

describe('ficheiro SHA-256', () => {
  const h = 'a'.repeat(32) + 'B'.repeat(32);
  it('aceita "hash  cesto.apk" ou só o hash; recusa o resto', () => {
    expect(parseSha256File(`${h}  cesto.apk\n`)).toBe(h.toLowerCase());
    expect(parseSha256File(h)).toBe(h.toLowerCase());
    expect(parseSha256File(`${h} *cesto.apk`)).toBe(h.toLowerCase());
    expect(parseSha256File('abc')).toBeNull();
    expect(parseSha256File('<html>404</html>')).toBeNull();
  });
});

describe('ler a release do GitHub', () => {
  const gh = {
    tag_name: 'v1.5.0',
    draft: false,
    prerelease: false,
    html_url: 'https://github.com/konhake/cesto/releases/tag/v1.5.0',
    published_at: '2026-12-29T10:00:00Z',
    body: '## Novidades\n- **Aviso de nova versão** ao abrir a app\n- Segurança',
    assets: [
      { name: 'cesto.apk', browser_download_url: 'https://github.com/konhake/cesto/releases/download/v1.5.0/cesto.apk' },
      { name: 'cesto.apk.sha256', browser_download_url: 'https://github.com/konhake/cesto/releases/download/v1.5.0/cesto.apk.sha256' },
    ],
  };
  it('versão, resumo e links', () => {
    expect(readRelease(gh)).toMatchObject({
      version: '1.5.0',
      summary: 'Novidades',
      apkUrl: gh.assets[0]!.browser_download_url,
      shaUrl: gh.assets[1]!.browser_download_url,
      pageUrl: gh.html_url,
    });
  });
  it('sem APK, links de fora, rascunho, pré-versão ou lixo', () => {
    expect(readRelease({ ...gh, assets: [] })?.apkUrl).toBeNull();
    expect(readRelease({ ...gh, assets: [{ name: 'cesto.apk', browser_download_url: 'https://evil.test/cesto.apk' }] })?.apkUrl).toBeNull();
    expect(readRelease({ ...gh, html_url: 'https://evil.test' })?.pageUrl).toBe('https://github.com/konhake/cesto/releases/latest');
    expect(readRelease({ ...gh, draft: true })).toBeNull();
    expect(readRelease({ ...gh, prerelease: true })).toBeNull();
    expect(readRelease({ ...gh, tag_name: 'natal' })).toBeNull();
    expect(readRelease('oops')).toBeNull();
    expect(readRelease({ message: 'API rate limit exceeded' })).toBeNull();
  });
  it('resumo curto, sem markdown', () => {
    expect(summarize('- **Aviso** de [versão](https://x.test)')).toBe('Aviso de versão');
    expect(summarize('x'.repeat(300)).length).toBeLessThanOrEqual(120);
    expect(summarize('')).toBe('');
  });
});
