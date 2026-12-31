import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDist = path.join(rootDir, 'dist');
const destDist = path.join(rootDir, 'desktop', 'app-dist');

if (!fs.existsSync(srcDist)) {
  console.error('[P-max desktop] pasta dist/ nao encontrada. Execute "npm run build" primeiro.');
  process.exit(1);
}

fs.rmSync(destDist, { recursive: true, force: true });
fs.cpSync(srcDist, destDist, {
  recursive: true,
  force: true,
  filter: (source) => {
    const rel = path.relative(srcDist, source).replace(/\\/g, '/');
    if (rel === 'downloads' || rel.startsWith('downloads/')) return false;
    if (rel.endsWith('.map')) return false;
    return true;
  },
});

console.log('[P-max desktop] dist/ copiado para desktop/app-dist/');
