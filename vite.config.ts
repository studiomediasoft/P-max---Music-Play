import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  const buildId = Date.now().toString(36);
  const buildTime = new Date().toISOString();
  const iconQuery = `?v=${buildId}`;

  return {
    define: {
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __APP_BUILD_TIME__: JSON.stringify(buildTime),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        includeAssets: ['apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/',
          name: 'P-max - Music Play',
          short_name: 'P-max',
          description: 'Leitor de música móvel para ficheiros MP3 e MP4, gestão de playlists e transferência via Bluetooth.',
          theme_color: '#0B0C0E',
          background_color: '#0B0C0E',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          lang: 'pt',
          orientation: 'any',
          prefer_related_applications: false,
          categories: ['music', 'entertainment', 'utilities'],
          share_target: {
            action: '/share-receive',
            method: 'POST',
            enctype: 'multipart/form-data',
            params: {
              title: 'title',
              text: 'text',
              url: 'url',
              files: [
                {
                  name: 'media',
                  accept: ['audio/*', 'video/mp4', 'video/webm', '.mp3', '.mp4', '.m4a', '.wav', '.ogg', '.aac'],
                },
              ],
            },
          },
          file_handlers: [
            {
              action: '/?tab=biblioteca',
              accept: {
                'audio/mpeg': ['.mp3'],
                'audio/mp4': ['.m4a'],
                'audio/wav': ['.wav'],
                'audio/ogg': ['.ogg'],
                'video/mp4': ['.mp4'],
                'video/webm': ['.webm'],
              },
            },
          ],
          shortcuts: [
            {
              name: 'Biblioteca',
              short_name: 'Biblioteca',
              description: 'Abrir músicas MP3 e MP4',
              url: '/?tab=biblioteca',
              icons: [{ src: `/pwa-192x192.png${iconQuery}`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Playlists',
              short_name: 'Playlists',
              description: 'Gerir as suas playlists',
              url: '/?tab=playlists',
              icons: [{ src: `/pwa-192x192.png${iconQuery}`, sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Bluetooth',
              short_name: 'Bluetooth',
              description: 'Transferir músicas via Bluetooth',
              url: '/?tab=bluetooth',
              icons: [{ src: `/pwa-192x192.png${iconQuery}`, sizes: '192x192', type: 'image/png' }],
            },
          ],
          icons: [
            {
              src: `/pwa-192x192.png${iconQuery}`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `/pwa-512x512.png${iconQuery}`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `/pwa-maskable-512x512.png${iconQuery}`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,jpg}'],
          globIgnores: ['downloads/**'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      {
        name: 'sync-pmax-build-meta',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const desktopDir = path.resolve(__dirname, 'desktop');
          const desktopPkgPath = path.join(desktopDir, 'package.json');
          let version = '1.0.0';
          try {
            if (fs.existsSync(desktopPkgPath)) {
              const pkg = JSON.parse(fs.readFileSync(desktopPkgPath, 'utf8'));
              if (pkg.version) version = String(pkg.version);
            }
          } catch {
            // keep default version
          }
          const meta = { version, buildId, buildTime };
          const distDir = path.resolve(__dirname, 'dist');
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(path.join(distDir, 'build-meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
          }
          if (fs.existsSync(desktopDir)) {
            fs.writeFileSync(path.join(desktopDir, 'build-info.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
          }

          // Publish manifest containing only real compiled desktop installers (.exe, .dmg, .AppImage)
          const publicDownloadsDir = path.resolve(__dirname, 'public', 'downloads');
          const outDownloadsDir = path.join(distDir, 'downloads');
          fs.mkdirSync(outDownloadsDir, { recursive: true });
          const installers: {
            windows: { fileName: string; url: string; size: number; isExternal?: boolean } | null;
            mac: { fileName: string; url: string; size: number; isExternal?: boolean } | null;
            linux: { fileName: string; url: string; size: number; isExternal?: boolean } | null;
          } = {
            windows: null,
            mac: null,
            linux: null,
          };

          if (fs.existsSync(publicDownloadsDir)) {
            for (const file of fs.readdirSync(publicDownloadsDir)) {
              const full = path.join(publicDownloadsDir, file);
              if (!fs.statSync(full).isFile()) continue;
              const size = fs.statSync(full).size;
              const entry = {
                fileName: file,
                url: `/downloads/${encodeURIComponent(file)}`,
                size,
              };
              if (/\.exe$/i.test(file)) {
                const dest = path.join(outDownloadsDir, file);
                if (!fs.existsSync(dest)) fs.copyFileSync(full, dest);
                if (!installers.windows || /setup|installer/i.test(file)) {
                  installers.windows = entry;
                }
              } else if (/\.dmg$/i.test(file)) {
                const dest = path.join(outDownloadsDir, file);
                if (!fs.existsSync(dest)) fs.copyFileSync(full, dest);
                installers.mac = entry;
              } else if (/\.AppImage$/i.test(file)) {
                const dest = path.join(outDownloadsDir, file);
                if (!fs.existsSync(dest)) fs.copyFileSync(full, dest);
                installers.linux = entry;
              }
            }

            // Fallback to direct external links / GitHub Releases repo configured in public/downloads/links.json
            const linksPath = path.join(publicDownloadsDir, 'links.json');
            let githubRepo = '';
            if (fs.existsSync(linksPath)) {
              try {
                const rawLinks = JSON.parse(fs.readFileSync(linksPath, 'utf8')) as {
                  githubRepo?: string;
                  windows?: string;
                  mac?: string;
                  linux?: string;
                };
                if (typeof rawLinks.githubRepo === 'string') {
                  githubRepo = rawLinks.githubRepo.trim();
                }
                const makeExternal = (rawUrl: unknown, fallbackName: string) => {
                  if (typeof rawUrl !== 'string') return null;
                  const trimmed = rawUrl.trim();
                  if (!/^https?:\/\//i.test(trimmed)) return null;
                  const cleanPath = trimmed.split('?')[0].split('#')[0];
                  const guessedName = cleanPath.split('/').pop() || fallbackName;
                  return {
                    fileName: guessedName,
                    url: trimmed,
                    size: 0,
                    isExternal: true,
                  };
                };
                if (!installers.windows) {
                  installers.windows = makeExternal(rawLinks.windows, 'P-max-Music-Play-Setup.exe');
                }
                if (!installers.mac) {
                  installers.mac = makeExternal(rawLinks.mac, 'P-max-Music-Play.dmg');
                }
                if (!installers.linux) {
                  installers.linux = makeExternal(rawLinks.linux, 'P-max-Music-Play.AppImage');
                }
              } catch {
                // ignore invalid links.json
              }
            }
            fs.writeFileSync(
              path.join(outDownloadsDir, 'manifest.json'),
              `${JSON.stringify({ ...meta, githubRepo, installers }, null, 2)}\n`,
              'utf8'
            );
          } else {
            fs.writeFileSync(
              path.join(outDownloadsDir, 'manifest.json'),
              `${JSON.stringify({ ...meta, githubRepo: '', installers }, null, 2)}\n`,
              'utf8'
            );
          }
        },
      },
      {
        name: 'serve-downloads-in-dev',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use('/downloads', (req, res, next) => {
            const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
            const downloadsRoot = path.resolve(__dirname, 'dist', 'downloads');
            const target = path.resolve(downloadsRoot, `.${urlPath}`);
            if (
              !target.startsWith(downloadsRoot + path.sep) ||
              !fs.existsSync(target) ||
              !fs.statSync(target).isFile()
            ) {
              return next();
            }
            const stat = fs.statSync(target);
            const ext = path.extname(target).toLowerCase();
            const contentType =
              ext === '.json'
                ? 'application/json; charset=utf-8'
                : 'application/octet-stream';
            res.setHeader('Content-Type', contentType);
            res.setHeader('Content-Length', String(stat.size));
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            if (ext !== '.json') {
              res.setHeader(
                'Content-Disposition',
                `attachment; filename="${path.basename(target)}"`
              );
            }
            fs.createReadStream(target).pipe(res);
          });
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
