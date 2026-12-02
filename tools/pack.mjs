// tools/pack.mjs — упаковка dist/ в numbrik.zip для Яндекс Игр (план, 0.4).
// Требование: index.html, assets/ и levels.json лежат В КОРНЕ архива.
// Запуск: npm run pack (сначала выполняется сборка).

import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const zipPath = join(root, 'numbrik.zip');

if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html не найден — сначала выполните npm run build');
  process.exit(1);
}

rmSync(zipPath, { force: true });
// -q тихо, -r рекурсивно; cd в dist гарантирует index.html в корне архива
execFileSync('zip', ['-qr', zipPath, '.'], { cwd: dist, stdio: 'inherit' });

console.log(`Готово: ${zipPath}`);
execFileSync('unzip', ['-l', zipPath], { stdio: 'inherit' });
