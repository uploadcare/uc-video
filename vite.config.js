/// <reference types="vitest/config" />
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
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
  plugins: [
    dts({ insertTypesEntry: true, include: ['v1'], exclude: ['v1/**/*.test.ts'] }),
    {
      // 0.x shipped a stylesheet; keep `@uploadcare/uc-video/style` importable. The player styles itself.
      name: 'uc-video:legacy-style',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'uc-video.css',
          source: '/* uc-video styles itself; this file is kept for 0.x imports. */\n',
        });
      },
    },
  ],
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'v1/index.ts'),
      },
      name: 'uc-video',
      fileName: 'uc-video',
    },
    rollupOptions: {
      external: [],
      output: {
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },

    resolve: {
      alias: {
        '@': resolve(__dirname),
      },
    },
  },
});
