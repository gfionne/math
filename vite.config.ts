import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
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
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Expose pdfjs-dist legacy worker (Safari/iOS compatible), cmaps, standard_fonts, wasm & iccs
      {
        name: 'pdfjs-cjk-assets',
        configureServer(server) {
          const pdfjsRoot = path.resolve(__dirname, 'node_modules/pdfjs-dist');
          const workerPolyfill =
            'if(typeof Response!=="undefined"&&!Response.prototype.bytes){Response.prototype.bytes=async function(){return new Uint8Array(await this.arrayBuffer());};}\n' +
            'if(typeof AbortSignal!=="undefined"&&!AbortSignal.any){AbortSignal.any=function(s){var c=new AbortController();for(var i=0;i<(s||[]).length;i++){var x=s[i];if(!x)continue;if(x.aborted){c.abort(x.reason);return c.signal;}x.addEventListener("abort",function(){c.abort(x.reason);},{once:true});}return c.signal;};}\n';
          server.middlewares.use('/pdfjs', (req, res, next) => {
            const rawPath = decodeURIComponent((req.url || '').split('?')[0]);
            const cleanRel = rawPath.replace(/^\/+/, '');
            if (cleanRel === 'pdf.worker.min.mjs') {
              const workerFile = path.resolve(
                pdfjsRoot,
                'legacy/build/pdf.worker.min.mjs',
              );
              if (!fs.existsSync(workerFile)) {
                next();
                return;
              }
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
              res.setHeader('Cache-Control', 'public, max-age=86400');
              res.end(workerPolyfill + fs.readFileSync(workerFile, 'utf-8'));
              return;
            }
            if (
              !cleanRel.startsWith('cmaps/') &&
              !cleanRel.startsWith('standard_fonts/') &&
              !cleanRel.startsWith('wasm/') &&
              !cleanRel.startsWith('iccs/')
            ) {
              next();
              return;
            }
            const targetFile = path.resolve(pdfjsRoot, cleanRel);
            if (
              !targetFile.startsWith(pdfjsRoot + path.sep) ||
              !fs.existsSync(targetFile) ||
              fs.statSync(targetFile).isDirectory()
            ) {
              next();
              return;
            }
            const ext = path.extname(targetFile).toLowerCase();
            const contentType =
              ext === '.wasm'
                ? 'application/wasm'
                : ext === '.js' || ext === '.mjs'
                  ? 'text/javascript; charset=utf-8'
                  : 'application/octet-stream';
            res.statusCode = 200;
            res.setHeader('Content-Type', contentType);
            res.setHeader('Cache-Control', 'public, max-age=86400');
            fs.createReadStream(targetFile).pipe(res);
          });
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          const pdfjsRoot = path.resolve(__dirname, 'node_modules/pdfjs-dist');
          for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
            const srcFolder = path.join(pdfjsRoot, folder);
            const destFolder = path.join(distDir, 'pdfjs', folder);
            if (fs.existsSync(distDir) && fs.existsSync(srcFolder)) {
              fs.cpSync(srcFolder, destFolder, {recursive: true, force: true});
            }
          }
          const srcWorker = path.join(
            pdfjsRoot,
            'legacy/build/pdf.worker.min.mjs',
          );
          const destWorker = path.join(distDir, 'pdfjs/pdf.worker.min.mjs');
          if (fs.existsSync(distDir) && fs.existsSync(srcWorker)) {
            const workerPolyfill =
              'if(typeof Response!=="undefined"&&!Response.prototype.bytes){Response.prototype.bytes=async function(){return new Uint8Array(await this.arrayBuffer());};}\n' +
              'if(typeof AbortSignal!=="undefined"&&!AbortSignal.any){AbortSignal.any=function(s){var c=new AbortController();for(var i=0;i<(s||[]).length;i++){var x=s[i];if(!x)continue;if(x.aborted){c.abort(x.reason);return c.signal;}x.addEventListener("abort",function(){c.abort(x.reason);},{once:true});}return c.signal;};}\n';
            fs.mkdirSync(path.dirname(destWorker), {recursive: true});
            fs.writeFileSync(
              destWorker,
              workerPolyfill + fs.readFileSync(srcWorker, 'utf-8'),
              'utf-8',
            );
          }
        },
      },
      // Automatically synchronize index.html <title> and meta tags from site-config.json
      {
        name: 'inject-site-config-html-title',
        transformIndexHtml(html) {
          try {
            const configPath = path.resolve(__dirname, 'site-config.json');
            if (!fs.existsSync(configPath)) return html;
            const cfg = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
            const titleText = [cfg.siteTitle, cfg.siteSubtitle]
              .filter(Boolean)
              .join(' | ');
            const descText = cfg.heroDescription || '';

            const escapeHtmlAttr = (val: string) =>
              val
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');

            let updated = html;
            if (titleText) {
              const safeTitle = escapeHtmlAttr(titleText);
              updated = updated.replace(
                /<title>[\s\S]*?<\/title>/,
                `<title>${safeTitle}</title>`,
              );
              updated = updated.replace(
                /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/,
                `<meta property="og:title" content="${safeTitle}" />`,
              );
            }
            if (descText) {
              const safeDesc = escapeHtmlAttr(descText);
              updated = updated.replace(
                /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
                `<meta name="description" content="${safeDesc}" />`,
              );
              updated = updated.replace(
                /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/,
                `<meta property="og:description" content="${safeDesc}" />`,
              );
            }
            return updated;
          } catch {
            return html;
          }
        },
      },
      // Dev middleware allowing developers in AI Studio to update site-config.json
      // with a single click in the UI before committing/deploying.
      {
        name: 'site-config-api',
        configureServer(server) {
          server.middlewares.use('/api/save-site-config', (req, res) => {
            if (req.method !== 'POST') {
              res.statusCode = 405;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({error: 'Method Not Allowed'}));
              return;
            }

            let body = '';
            req.on('data', (chunk) => {
              body += chunk;
            });
            req.on('end', () => {
              try {
                const targetPath = path.resolve(__dirname, 'site-config.json');
                const existing = fs.existsSync(targetPath)
                  ? JSON.parse(fs.readFileSync(targetPath, 'utf-8'))
                  : {};
                const parsed = JSON.parse(body || '{}');

                const nextConfig = {
                  spreadsheetId:
                    parsed.spreadsheetId !== undefined
                      ? String(parsed.spreadsheetId).trim()
                      : existing.spreadsheetId || '',
                  tabName:
                    (parsed.tabName !== undefined
                      ? String(parsed.tabName).trim()
                      : existing.tabName) || 'Posts',
                  siteTitle:
                    (parsed.siteTitle !== undefined
                      ? String(parsed.siteTitle).trim()
                      : existing.siteTitle) || 'PesMath 數學期刊',
                  siteSubtitle:
                    (parsed.siteSubtitle !== undefined
                      ? String(parsed.siteSubtitle).trim()
                      : existing.siteSubtitle) ||
                    'PesMath 數學教學社群 · 期刊與知識專欄',
                  heroHeading:
                    (parsed.heroHeading !== undefined
                      ? String(parsed.heroHeading).trim()
                      : existing.heroHeading) || 'AI領航 徜徉酷數',
                  heroDescription:
                    (parsed.heroDescription !== undefined
                      ? String(parsed.heroDescription).trim()
                      : existing.heroDescription) ||
                    '網站彙整pes在數學教育上的設計、開發與研究，結合數位學習工具、ＡＩ模組規劃而建立雲端教案資源；供西門社群教師及班級親師生使用為主。',
                  sitePrimaryColor: (() => {
                    const candidate =
                      parsed.sitePrimaryColor !== undefined
                        ? String(parsed.sitePrimaryColor).trim()
                        : String(existing.sitePrimaryColor || '');
                    return /^#[0-9a-fA-F]{6}$/.test(candidate)
                      ? candidate.toUpperCase()
                      : /^#[0-9a-fA-F]{6}$/.test(
                            String(existing.sitePrimaryColor || ''),
                          )
                        ? String(existing.sitePrimaryColor).toUpperCase()
                        : '#1E3A8A';
                  })(),
                  siteTemplate: (() => {
                    const allowed = new Set([
                      'editorial',
                      'modern-nordic',
                      'campus-warm',
                      'classic-museum',
                      'dark-chalkboard',
                    ]);
                    const candidate =
                      parsed.siteTemplate !== undefined
                        ? String(parsed.siteTemplate).trim().toLowerCase()
                        : String(existing.siteTemplate || '').trim().toLowerCase();
                    if (allowed.has(candidate)) return candidate;
                    const existingVal = String(existing.siteTemplate || '')
                      .trim()
                      .toLowerCase();
                    return allowed.has(existingVal) ? existingVal : 'editorial';
                  })(),
                  autoDynamicTitle:
                    typeof parsed.autoDynamicTitle === 'boolean'
                      ? parsed.autoDynamicTitle
                      : existing.autoDynamicTitle ?? true,
                  autoTitleFromSheet:
                    typeof parsed.autoTitleFromSheet === 'boolean'
                      ? parsed.autoTitleFromSheet
                      : existing.autoTitleFromSheet ?? true,
                  ...(parsed.footerTitle !== undefined
                    ? {footerTitle: String(parsed.footerTitle).trim().slice(0, 4000)}
                    : {}),
                  ...(typeof parsed.footerTitleColor === 'string' &&
                  /^#[0-9a-fA-F]{6}$/.test(parsed.footerTitleColor.trim())
                    ? {footerTitleColor: parsed.footerTitleColor.trim().toUpperCase()}
                    : {}),
                  ...(parsed.footerCopyright !== undefined
                    ? {footerCopyright: String(parsed.footerCopyright).trim().slice(0, 4000)}
                    : {}),
                  ...(parsed.footerContactEmail !== undefined
                    ? {footerContactEmail: String(parsed.footerContactEmail).trim().slice(0, 160)}
                    : {}),
                  ...(parsed.footerExtraNote !== undefined
                    ? {footerExtraNote: String(parsed.footerExtraNote).trim().slice(0, 6000)}
                    : {}),
                };

                const content = JSON.stringify(nextConfig, null, 2) + '\n';
                fs.writeFileSync(targetPath, content, 'utf-8');

                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(
                  JSON.stringify({
                    success: true,
                    ...nextConfig,
                  }),
                );
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({error: err?.message || 'Failed to save'}));
              }
            });
          });
        },
      },
    ],
    resolve: {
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
