// Compila a app Android (APK assinado) — uso: npm run android:apk
// Endereço dos dados publicados (para a app se atualizar sozinha):
//   CESTO_DATA_URL=https://<utilizador>.github.io/<repo>/data/ npm run android:apk
// Sem ele, a app usa só os dados incluídos no APK.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const run = (cmd, cwd = root, env = {}) => execSync(cmd, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });

const url = process.env.CESTO_DATA_URL ?? '';
if (url && !/^https:\/\/.+\/$/.test(url)) throw new Error('CESTO_DATA_URL deve começar por https:// e acabar em /');
const define = url ? ` --define "CESTO_DATA_URL='${url}'"` : '';
console.log(url ? `Dados online: ${url}` : 'Sem CESTO_DATA_URL: a app usa só os dados incluídos no APK.');

run(`npx ng build --configuration production${define}`);
run('node scripts/csp.mjs dist/cesto/browser');
run('npx cap sync android');

// Java e SDK do Android Studio, se não estiverem definidos
const env = {};
const studioJbr = 'C:/Program Files/Android/Android Studio/jbr';
if (!process.env.JAVA_HOME && existsSync(studioJbr)) env.JAVA_HOME = studioJbr;
const sdk = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : '';
if (!process.env.ANDROID_HOME && sdk && existsSync(sdk)) env.ANDROID_HOME = sdk;

const gradlew = join(root, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
run(`"${gradlew}" assembleRelease`, join(root, 'android'), env);

const apk = join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const out = join(root, 'dist', 'cesto.apk');
copyFileSync(apk, out);
console.log(`\nAPK pronto: ${out}`);
