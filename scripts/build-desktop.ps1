# Gera o instalador Windows (.exe) offline do P-max - Music Play
$ErrorActionPreference = "Stop"

Write-Host "==> P-max - Music Play: a atualizar versao e a compilar interface..." -ForegroundColor Cyan
$env:PMAX_BUMP_PATCH = "true"
node scripts/sync-desktop-version.mjs
npm run build
node scripts/prepare-desktop-dist.mjs

Write-Host "==> A preparar empacotador Electron..." -ForegroundColor Cyan
Push-Location desktop
if (-not (Test-Path "node_modules")) {
  npm install
}

Write-Host "==> A gerar instalador (.exe) e versao portatil..." -ForegroundColor Cyan
npm run build:win
Pop-Location

Write-Host "==> Concluido! Executaveis em: desktop\release\" -ForegroundColor Green
