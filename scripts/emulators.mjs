// Corre um comando com os emuladores do Firebase (Auth + Firestore), sem projeto real (demo-cesto).
// Usa o Java do Android Studio (pasta jbr) se não houver JAVA_HOME. Uso: node scripts/emulators.mjs "<comando>"
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const env = { ...process.env };
if (!env.JAVA_HOME) {
  for (const p of ['C:/Program Files/Android/Android Studio/jbr', '/Applications/Android Studio.app/Contents/jbr/Contents/Home', '/opt/android-studio/jbr']) {
    if (existsSync(p)) {
      env.JAVA_HOME = p;
      break;
    }
  }
}
// No Windows a variável chama-se "Path" (e a cópia de process.env perde a indiferença a maiúsculas):
// acrescenta o Java à que existe, em vez de criar uma segunda "PATH" vazia.
const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
if (env.JAVA_HOME) env[pathKey] = `${join(env.JAVA_HOME, 'bin')}${process.platform === 'win32' ? ';' : ':'}${env[pathKey] ?? ''}`;

const cmd = process.argv[2];
if (!cmd) {
  console.error('Uso: node scripts/emulators.mjs "<comando>"');
  process.exit(2);
}
const only = process.argv[3] ?? 'auth,firestore';
const r = spawnSync('npx', ['firebase', 'emulators:exec', '--only', only, '--project', 'demo-cesto', JSON.stringify(cmd)], {
  stdio: 'inherit',
  env,
  shell: true,
});
process.exit(r.status ?? 1);
