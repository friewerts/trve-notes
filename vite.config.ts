import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Base path of the deployed app. GitHub Pages serves the app below
 * `/<repo>/`, so the deploy workflow sets BASE_PATH=/trve-notes/.
 */
const base = process.env.BASE_PATH ?? '/'
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

const PDFJS_DIR = resolve(import.meta.dirname, 'node_modules/pdfjs-dist')
/** pdf.js runtime data (fonts, cmaps, wasm decoders) served below `pdfjs/`. */
const PDFJS_ASSET_DIRS = ['standard_fonts', 'cmaps', 'wasm', 'iccs']
const PDFJS_SKIP = /quickjs|LICENSE/

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? listFiles(full).map((f) => join(name, f)) : [name]
  })
}

/** Serves (dev) and emits (build) the pdf.js data files the viewer needs. */
function pdfjsAssets(): Plugin {
  return {
    name: 'trve-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? ''
        const prefix = `${base}pdfjs/`
        if (!url.startsWith(prefix)) return next()
        const file = resolve(PDFJS_DIR, url.slice(prefix.length))
        if (!file.startsWith(PDFJS_DIR) || !existsSync(file)) return next()
        if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm')
        res.end(readFileSync(file))
      })
    },
    generateBundle() {
      for (const dir of PDFJS_ASSET_DIRS) {
        for (const rel of listFiles(join(PDFJS_DIR, dir))) {
          if (PDFJS_SKIP.test(rel)) continue
          this.emitFile({
            type: 'asset',
            fileName: `pdfjs/${dir}/${rel.split('\\').join('/')}`,
            source: readFileSync(join(PDFJS_DIR, dir, rel)),
          })
        }
      }
    },
  }
}

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    pdfjsAssets(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      injectManifest: {
        globPatterns: [
          '**/*.{js,mjs,css,html,svg,png,ico,woff2,webmanifest}',
          'pdfjs/wasm/*.wasm',
          'pdfjs/standard_fonts/*',
        ],
        globIgnores: ['**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      devOptions: { enabled: false, type: 'module' },
      manifest: {
        id: base,
        name: 'trve notes – Posaunennoten',
        short_name: 'trve notes',
        description:
          'Kostenlose Posaunennoten anzeigen, verwalten und bei Proben oder Auftritten freihändig umblättern.',
        lang: 'de',
        dir: 'ltr',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#f6f4ef',
        theme_color: '#f6f4ef',
        categories: ['music', 'education', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
        shortcuts: [
          { name: 'Setlists', url: `${base}#/setlists`, icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Kostenlose Noten entdecken', short_name: 'Entdecken', url: `${base}#/discover`, icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
        ],
        share_target: {
          action: `${base}share-target`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [{ name: 'files', accept: ['application/pdf', '.pdf', 'image/*'] }],
          },
        },
        file_handlers: [
          {
            action: base,
            accept: {
              'application/pdf': ['.pdf'],
              'image/png': ['.png'],
              'image/jpeg': ['.jpg', '.jpeg'],
              'image/webp': ['.webp'],
            },
          },
        ],
        launch_handler: { client_mode: ['focus-existing', 'auto'] },
      },
    }),
  ],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600,
  },
})
