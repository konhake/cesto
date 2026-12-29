// Escreve a Content-Security-Policy no index.html já compilado (o GitHub Pages não deixa definir cabeçalhos).
// Os scripts do loading são ficheiros da própria origem (arranque-tema.js, arranque.js): entram por 'self'.
// O único <script> inline que sobra (o do Angular para o CSS crítico) entra por hash: sem 'unsafe-inline'.
// Fins de linha: o browser converte CRLF/CR em LF ANTES de calcular o hash (pré-processamento do HTML).
// Um index.html com CRLF (git com core.autocrlf=true no Windows) dava hashes errados e a CSP bloqueava
// os scripts: a app ficava presa no loading (APK 1.5.0). Por isso normalizamos para LF e gravamos assim.
// Uso: node scripts/csp.mjs <pasta com index.html> [--emulators]
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist/cesto/browser';
const emulators = process.argv.includes('--emulators');
const file = join(dir, 'index.html');
let html = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');

// tira uma CSP antiga (para poder correr duas vezes)
html = html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/g, '');

const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
  .map((m) => m[1])
  .filter((s) => s.trim())
  .map((s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`);

// Firebase: Auth (identitytoolkit, securetoken), Firestore (firestore.googleapis.com) e o popup do Google
// (apis.google.com carrega o gapi; o iframe de auth vem do authDomain *.firebaseapp.com).
const local = emulators ? ' http://127.0.0.1:9099 http://127.0.0.1:8080 ws://127.0.0.1:8080' : '';
const policy = [
  "default-src 'self'",
  `script-src 'self' ${hashes.join(' ')} https://apis.google.com`,
  // Ionic e Angular injetam <style> em tempo de execução: sem isto a app fica sem estilos
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' data: https://*.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://apis.google.com https://api.github.com https://konhake.github.io${local}`,
  'frame-src https://*.firebaseapp.com https://accounts.google.com https://apis.google.com',
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
if (!/<meta charset="utf-8"\s*\/?>/i.test(html)) throw new Error('index.html sem <meta charset="utf-8">');
html = html.replace(/(<meta charset="utf-8"\s*\/?>)/i, `$1\n    ${meta}`);
writeFileSync(file, html);

// confirmação: os hashes do ficheiro gravado são exatamente os que estão na CSP
const written = readFileSync(file, 'utf8');
for (const m of written.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
  if (!m[1].trim()) continue;
  const h = `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n'), 'utf8').digest('base64')}'`;
  if (!written.includes(h)) throw new Error(`CSP: script inline sem hash certo (${m[1].slice(0, 40)}…)`);
}

// o service worker confere o SHA-1 de cada ficheiro: atualiza o do index.html, senão não instala
const ngsw = join(dir, 'ngsw.json');
try {
  const j = JSON.parse(readFileSync(ngsw, 'utf8'));
  const sha1 = createHash('sha1').update(readFileSync(file)).digest('hex');
  let n = 0;
  for (const k of Object.keys(j.hashTable ?? {})) if (k.endsWith('/index.html')) ((j.hashTable[k] = sha1), n++);
  writeFileSync(ngsw, JSON.stringify(j, null, 2));
  if (!n) console.warn('Aviso: ngsw.json sem /index.html');
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
console.log(`CSP escrita em ${file}: ${hashes.length} scripts inline por hash${emulators ? ' (+ emuladores locais)' : ''}.`);
