import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const desktopDir = path.join(rootDir, 'desktop');
const desktopPkgPath = path.join(desktopDir, 'package.json');
const buildInfoPath = path.join(desktopDir, 'build-info.json');

const buildId = process.env.PMAX_BUILD_ID || Date.now().toString(36);
const buildTime = new Date().toISOString();
const runNumber = process.env.GITHUB_RUN_NUMBER || process.env.PMAX_BUILD_NUMBER;

let version = '1.0.0';
if (fs.existsSync(desktopPkgPath)) {
  const pkg = JSON.parse(fs.readFileSync(desktopPkgPath, 'utf8'));
  const current = String(pkg.version || '1.0.0').split('.');
  const major = current[0] || '1';
  const minor = current[1] || '0';
  const patch = runNumber
    ? String(runNumber)
    : String(Number(current[2] || 0) + (process.env.PMAX_BUMP_PATCH === 'true' ? 1 : 0));
  version = `${major}.${minor}.${patch}`;

  if (pkg.version !== version) {
    pkg.version = version;
    fs.writeFileSync(desktopPkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  }
}

fs.mkdirSync(desktopDir, { recursive: true });
fs.writeFileSync(
  buildInfoPath,
  `${JSON.stringify({ version, buildId, buildTime }, null, 2)}\n`,
  'utf8'
);

console.log(`[P-max desktop] synced v${version} (${buildId})`);
