// Publica o APK nas Releases do GitHub, com o ficheiro de verificação.
// Uso (depois de npm run android:apk):  npm run android:release -- "Notas da versão"
// Cria a tag vX.Y.Z (versionName de android/app/build.gradle) com:
//   cesto.apk          — nome fixo (o link …/releases/latest/download/cesto.apk continua a servir)
//   cesto.apk.sha256   — "<sha256>  cesto.apk"; a app recusa instalar se o ficheiro não bater certo
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const notes = process.argv.slice(2).join(' ').trim();
if (!notes) {
  console.error('Uso: npm run android:release -- "Notas da versão (a 1.ª linha aparece no aviso da app)"');
  process.exit(2);
}

const gradle = readFileSync(join(root, 'android', 'app', 'build.gradle'), 'utf8');
const version = /versionName\s+"(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)"/.exec(gradle)?.[1];
if (!version) throw new Error('versionName não encontrado em android/app/build.gradle');
const tag = `v${version}`;

const apk = join(root, 'dist', 'cesto.apk');
if (!existsSync(apk)) throw new Error('Falta dist/cesto.apk: corre primeiro npm run android:apk');
const ageMin = (Date.now() - statSync(apk).mtimeMs) / 60000;
if (ageMin > 120) console.warn(`Aviso: dist/cesto.apk tem ${Math.round(ageMin)} minutos. Confirma que é a versão ${version}.`);

// a versão dentro do APK tem de ser a da tag (aapt do Android SDK, se existir)
const sdk = process.env.ANDROID_HOME || (process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : '');
const tools = sdk && existsSync(join(sdk, 'build-tools')) ? readdirSync(join(sdk, 'build-tools')).sort().reverse() : [];
const aapt = tools.map((t) => join(sdk, 'build-tools', t, process.platform === 'win32' ? 'aapt.exe' : 'aapt')).find((p) => existsSync(p));
if (aapt) {
  const badging = execFileSync(aapt, ['dump', 'badging', apk], { encoding: 'utf8' });
  const inApk = /versionName='([^']+)'/.exec(badging)?.[1];
  const pkg = /package: name='([^']+)'/.exec(badging)?.[1];
  if (pkg !== 'pt.cesto.app') throw new Error(`O APK é de outro pacote (${pkg})`);
  if (inApk !== version) throw new Error(`O APK tem a versão ${inApk}, mas o build.gradle diz ${version}`);
  console.log(`APK confirmado: ${pkg} ${inApk}`);
} else {
  console.warn('Aviso: aapt não encontrado; não confirmei a versão dentro do APK.');
}

const sha = createHash('sha256').update(readFileSync(apk)).digest('hex');
const shaFile = join(root, 'dist', 'cesto.apk.sha256');
writeFileSync(shaFile, `${sha}  cesto.apk\n`);
console.log(`SHA-256: ${sha}`);

const gh = process.env.GH || (process.env.LOCALAPPDATA && existsSync(join(process.env.LOCALAPPDATA, 'gh-cli', 'bin', 'gh.exe')) ? join(process.env.LOCALAPPDATA, 'gh-cli', 'bin', 'gh.exe') : 'gh');
execFileSync(gh, ['release', 'create', tag, apk, shaFile, '--title', `Cesto ${version}`, '--notes', notes, '--latest'], { cwd: root, stdio: 'inherit' });
console.log(`\nPublicado: ${tag} (cesto.apk + cesto.apk.sha256)`);
