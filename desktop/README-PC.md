# P-max - Music Play — Executável Offline para PC

Este diretório contém tudo o necessário para gerar o instalador offline do **P-max - Music Play** para PC (`.exe` para Windows, `.dmg` para macOS e `.AppImage` para Linux), com **atualização automática**.

## Opção 1 — Atualização automática na nuvem (Recomendada)

1. Sincronize este projeto com um repositório **GitHub**.
2. Sempre que houver uma alteração no código, o workflow `.github/workflows/build-desktop.yml` compila automaticamente:
   - `P-max-Music-Play-Setup-<versão>.exe` (instalador com atalho no Ambiente de Trabalho e Menu Iniciar)
   - `P-max-Music-Play-Portable-<versão>.exe` (executável portátil sem instalação)
   - `latest.yml` (manifesto de atualização automática)
3. O `.exe` instalado no PC verifica silenciosamente novas versões quando existe internet e atualiza automaticamente, continuando a funcionar **100% offline** quando não há ligação.

## Opção 2 — Gerar o `.exe` localmente no Windows

Na pasta raiz do projeto, execute no PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-desktop.ps1
```

Os ficheiros `.exe` ficam em `desktop/release/`.

## Opção 3 — Instalar diretamente pelo Chrome / Edge (sem compilar `.exe`)

No PC, abra a aplicação publicada no **Google Chrome** ou **Microsoft Edge**, clique em **Instalar no PC** e confirme. A aplicação fica instalada no Windows com janela própria, ícone no Menu Iniciar, funcionamento **offline** e **atualização automática** sempre que o programa é atualizado.
