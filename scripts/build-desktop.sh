#!/usr/bin/env bash
set -euo pipefail

echo "==> P-max - Music Play: a atualizar versão e a compilar interface..."
PMAX_BUMP_PATCH=true node scripts/sync-desktop-version.mjs
npm run build
node scripts/prepare-desktop-dist.mjs

echo "==> A preparar empacotador Electron..."
pushd desktop >/dev/null
if [ ! -d "node_modules" ]; then
  npm install
fi

case "$(uname -s)" in
  Darwin*) npm run build:mac ;;
  Linux*) npm run build:linux ;;
  *) npm run build:win ;;
esac
popd >/dev/null

echo "==> Concluído! Instalador disponível em desktop/release/"
