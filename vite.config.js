/// <reference types="vitest/config" />
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, transformWithEsbuild } from 'vite';
import dts from 'vite-plugin-dts';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * The npm build leaves Video.js, hls.js and the Uploadcare URL helpers to the
 * host's bundler, so a page that also uses Video.js 10 gets one copy and the
 * package manager can flag version conflicts. `?inline` CSS is still bundled:
 * it's a Vite transform the host's bundler may not have.
 */
const isNpmExternal = (id) =>
  !id.includes('?') &&
  /^(@videojs\/|hls\.js(\/|$)|@uploadcare\/cdn-url(\/|$))/.test(id);

/**
 * Minifies the CDN build. Vite's own pass skips whitespace for ES output in
 * library mode (bundlers don't need it, but the CDN serves files as they are),
 * so it's turned off and this minifies the finished files of both formats,
 * after the UMD wrapper is added. Export names are kept, so the chunks still
 * link up.
 */
const minifyChunks = () => ({
  name: 'uc-video:minify-chunks',
  async generateBundle(_options, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type !== 'chunk') continue;
      const result = await transformWithEsbuild(file.code, file.fileName, {
        minify: true,
        // The browser floor (Safari 16.4) runs ES2022 as is, so nothing is lowered.
        target: 'es2022',
        // Keeps license notices (Video.js is Apache-2.0) in the redistributed files.
        legalComments: 'inline',
      });
      file.code = result.code;
    }
  },
});

/**
 * Two builds into `dist/`:
 *
 * - `vite build` (npm): `dist/index.js` + `dist/chunks/`, dependencies external,
 *   types. This is what `exports` points bundlers to.
 * - `vite build --mode cdn`: `dist/uc-video.js` + `dist/cdn/` (ES, minified,
 *   self-contained, lazy chunks) and `dist/uc-video.umd.cjs` (one file).
 *   `dist/uc-video.js` keeps the jsDelivr URL from 0.x working.
 */
export default defineConfig(({ mode }) => {
  const cdn = mode === 'cdn';

  return {
    // Lazily imported, so Vite would only discover them mid-session and reload.
    optimizeDeps: {
      include: [
        '@videojs/html/video/neutral-skin',
        '@videojs/html/video/compat-skin',
        '@videojs/html/video/scaffold-skin',
        '@videojs/html/media/hlsjs-video',
        'hls.js',
      ],
    },
    test: {
      coverage: {
        provider: 'v8',

        reporter: ['text', 'html'],
        reportsDirectory: './coverage',
        all: true,
        exclude: ['**/node_modules/**', '**/dist/**'],
      },
      projects: [
        {
          resolve: {
            alias: {
              '@': __dirname,
            },
          },
          test: {
            include: ['v1/**/*.e2e.test.ts'],
            browser: {
              provider: 'playwright',
              enabled: true,
              instances: [{ browser: 'chromium' }],
            },
          },
        },
      ],
    },
    // `public/` holds the dev page's assets; they don't belong in the package.
    publicDir: false,
    plugins: cdn
      ? [minifyChunks()]
      : [
          dts({
            insertTypesEntry: true,
            include: ['v1'],
            exclude: ['v1/**/*.test.ts', 'v1/test/**'],
          }),
          {
            // 0.x shipped a stylesheet; keep `@uploadcare/uc-video/style` importable. The player styles itself.
            name: 'uc-video:legacy-style',
            generateBundle() {
              this.emitFile({
                type: 'asset',
                fileName: 'uc-video.css',
                source:
                  '/* uc-video styles itself; this file is kept for 0.x imports. */\n',
              });
            },
          },
        ],
    build: {
      // The CDN build runs second and adds to the npm build's output.
      emptyOutDir: !cdn,
      // The CDN build is minified by `minifyChunks`.
      minify: false,
      lib: {
        entry: { index: resolve(__dirname, 'v1/index.ts') },
        name: 'uc-video',
        formats: cdn ? ['es', 'umd'] : ['es'],
        fileName: (format) =>
          !cdn
            ? 'index.js'
            : format === 'es'
              ? 'uc-video.js'
              : 'uc-video.umd.cjs',
      },
      rollupOptions: {
        external: cdn ? [] : isNpmExternal,
        output: {
          chunkFileNames: cdn
            ? 'cdn/[name]-[hash].js'
            : 'chunks/[name]-[hash].js',
        },
      },
    },
  };
});
