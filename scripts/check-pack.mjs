#!/usr/bin/env node
/**
 * Checks the package as consumers get it. Run after `npm run build`.
 *
 * 1. Every path in `main`, `module`, `types` and `exports` is in the tarball.
 * 2. The npm build imports Video.js, hls.js and @uploadcare/cdn-url instead of
 *    bundling them, and the CDN build has no bare imports left.
 * 3. A Vite app that imports `@uploadcare/uc-video` *and* Video.js itself ends
 *    up with one copy of Video.js, and the player loads the HLS fixture in
 *    Chromium. Same for the CDN build loaded from a `<script>`.
 * 4. Unless `--no-install`: installing the packed tarball into an empty
 *    project pulls in the Video.js peers (npm 7+), with one copy of each, and
 *    step 3 passes there too, resolving through the real `exports` map.
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const FIXTURES = join(ROOT, 'v1/test/fixtures');
const PEERS = ['@videojs/html', '@videojs/hlsjs-video'];
const install = !process.argv.includes('--no-install');

let failed = 0;
const pass = (message) => console.log(`  ✓ ${message}`);
const fail = (message) => {
  failed++;
  console.log(`  ✗ ${message}`);
};
const check = (ok, message) => (ok ? pass(message) : fail(message));
const step = (title) => console.log(`\n${title}`);

const npm = (args, cwd = ROOT) =>
  execFileSync('npm', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

const walk = (dir, filter, found = []) => {
  if (!existsSync(dir)) return found;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, filter, found);
    else if (filter(path)) found.push(path);
  }
  return found;
};

const exportTargets = (value) =>
  typeof value === 'string'
    ? [value]
    : Object.values(value ?? {}).flatMap(exportTargets);

if (
  !existsSync(join(DIST, 'index.js')) ||
  !existsSync(join(DIST, 'uc-video.js'))
) {
  console.error('dist/ is missing or incomplete. Run `npm run build` first.');
  process.exit(1);
}

// 1. ---------------------------------------------------------------------------
step('Tarball contents');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const [packed] = JSON.parse(
  npm(['pack', '--dry-run', '--json', '--ignore-scripts']),
);
const packedFiles = new Set(packed.files.map((file) => file.path));
for (const target of new Set([
  pkg.main,
  pkg.module,
  pkg.types,
  ...exportTargets(pkg.exports),
])) {
  const path = normalize(target).replace(/^\.\//, '');
  check(packedFiles.has(path), `${target} is published`);
}
check(
  ![...packedFiles].some((path) => /(^|\/)test\/|vite\.svg$/.test(path)),
  'no test files or dev assets are published',
);
check(
  PEERS.every(
    (name) => pkg.peerDependencies?.[name] && !pkg.dependencies?.[name],
  ),
  `${PEERS.join(' and ')} are peer dependencies only`,
);

// 2. ---------------------------------------------------------------------------
step('Build output');
const npmFiles = [
  join(DIST, 'index.js'),
  ...walk(join(DIST, 'chunks'), (p) => p.endsWith('.js')),
];
const npmCode = npmFiles.map((file) => readFileSync(file, 'utf8')).join('\n');
check(
  /from\s*["']@videojs\/html["']/.test(npmCode),
  'the npm build imports @videojs/html',
);
check(
  !/function safeDefine\b/.test(npmCode),
  'the npm build does not bundle Video.js',
);
check(
  !/class Hls\b|hlsDefaultConfig/.test(npmCode),
  'the npm build does not bundle hls.js',
);

const cdnFiles = [
  join(DIST, 'uc-video.js'),
  ...walk(join(DIST, 'cdn'), (p) => p.endsWith('.js')),
];
// `$` skips template strings such as hls.js's `from "${e}" SourceBuffer` log message.
const bareImport = /(?:\bfrom|\bimport)\s*\(?\s*["'](?![./$])[^"'$]+["']/;
const withBare = cdnFiles.filter((file) =>
  bareImport.test(readFileSync(file, 'utf8')),
);
check(
  withBare.length === 0,
  `the CDN build has no bare imports${withBare.length ? `: ${withBare.join(', ')}` : ''}`,
);

// 3 and 4 -----------------------------------------------------------------------
const PAGE = (script) => `<!doctype html>
<meta charset="utf-8">
<uc-video src="/fixtures/hls/master.m3u8" loading="eager" muted style="width: 640px"></uc-video>
${script}`;

/** Builds a Vite app in `root` that uses uc-video next to Video.js itself. */
const buildConsumer = async (root, alias) => {
  writeFileSync(
    join(root, 'main.js'),
    `import '@uploadcare/uc-video';\n// The host uses Video.js too.\nimport '@videojs/html/video/player';\n`,
  );
  writeFileSync(
    join(root, 'index.html'),
    PAGE('<script type="module" src="./main.js"></script>'),
  );
  const outDir = join(root, 'out');
  await build({
    root,
    base: '/app/',
    configFile: false,
    logLevel: 'error',
    resolve: alias ? { alias } : undefined,
    build: { outDir, emptyOutDir: true, minify: false },
  });
  const code = walk(outDir, (p) => p.endsWith('.js'))
    .map((p) => readFileSync(p, 'utf8'))
    .join('\n');
  return {
    outDir,
    copies: code.match(/function safeDefine(\$\d+)?\(/g)?.length ?? 0,
  };
};

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.cjs': 'text/javascript',
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.mp4': 'video/mp4',
  '.m4s': 'video/iso.segment',
  '.vtt': 'text/vtt',
};

/** Serves `/` → page, `/dist/*`, `/fixtures/*` and `/app/*` (when given). */
const serve = (appDir) =>
  new Promise((resolveServer) => {
    const mounts = {
      '/dist/': DIST,
      '/fixtures/': FIXTURES,
      ...(appDir && { '/app/': appDir }),
    };
    const server = createServer((req, res) => {
      const url = new URL(req.url, 'http://localhost').pathname;
      if (url === '/cdn.html') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(
          PAGE('<script type="module" src="/dist/uc-video.js"></script>'),
        );
        return;
      }
      const mount = Object.keys(mounts).find((prefix) =>
        url.startsWith(prefix),
      );
      const file =
        mount &&
        normalize(join(mounts[mount], url.slice(mount.length) || 'index.html'));
      if (
        !file ||
        !file.startsWith(mounts[mount]) ||
        !existsSync(file) ||
        statSync(file).isDirectory()
      ) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      });
      res.end(readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => resolveServer(server));
  });

/** Opens `path` and waits for the player to read the fixture's metadata. */
const smoke = async (browser, origin, path, label) => {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('requestfailed', (request) =>
    errors.push(`failed: ${request.url()}`),
  );
  page.on(
    'response',
    (response) =>
      response.status() >= 400 &&
      errors.push(`${response.status()}: ${response.url()}`),
  );
  try {
    await page.goto(`${origin}${path}`);
    const duration = await page.evaluate(
      () =>
        new Promise((resolveDuration, reject) => {
          setTimeout(
            () => reject(new Error('no loadedmetadata within 15 s')),
            15_000,
          );
          customElements.whenDefined('uc-video').then(() => {
            const el = document.querySelector('uc-video');
            if (el.duration > 0) resolveDuration(el.duration);
            el.addEventListener(
              'loadedmetadata',
              () => resolveDuration(el.duration),
              { once: true },
            );
          });
        }),
    );
    check(
      Math.round(duration) === 6 && errors.length === 0,
      `${label}: loads the HLS fixture (duration ${duration.toFixed(1)} s)${errors.length ? `; errors: ${errors.join('; ')}` : ''}`,
    );
  } catch (error) {
    fail(
      `${label}: ${error.message}${errors.length ? `; errors: ${errors.join('; ')}` : ''}`,
    );
  } finally {
    await page.close();
  }
};

const runApp = async (browser, root, alias, label) => {
  const { outDir, copies } = await buildConsumer(root, alias);
  check(
    copies === 1,
    `${label}: the app bundles one copy of Video.js (found ${copies})`,
  );
  const server = await serve(outDir);
  const { port } = server.address();
  await smoke(browser, `http://127.0.0.1:${port}`, '/app/index.html', label);
  server.close();
};

const browser = await chromium.launch();
const scratch = [];
try {
  step('In the browser (Chromium)');
  const server = await serve();
  await smoke(
    browser,
    `http://127.0.0.1:${server.address().port}`,
    '/cdn.html',
    'CDN build via <script type="module">',
  );
  server.close();

  // Inside the repo, so Video.js resolves from its node_modules.
  const local = join(ROOT, 'node_modules/.cache/uc-video-check-pack');
  mkdirSync(local, { recursive: true });
  scratch.push(local);
  await runApp(
    browser,
    local,
    { '@uploadcare/uc-video': join(DIST, 'index.js') },
    'Vite app with the npm build',
  );

  if (!install) {
    step('Installing the tarball: skipped (--no-install)');
  } else {
    step('Installing the tarball into an empty project');
    const project = mkdtempSync(join(tmpdir(), 'uc-video-consumer-'));
    scratch.push(project);
    const [tarball] = JSON.parse(
      npm([
        'pack',
        '--json',
        '--ignore-scripts',
        '--pack-destination',
        project,
      ]),
    );
    writeFileSync(
      join(project, 'package.json'),
      JSON.stringify({ name: 'consumer', private: true, type: 'module' }),
    );
    npm(
      [
        'install',
        `./${tarball.filename}`,
        '--no-audit',
        '--no-fund',
        '--ignore-scripts',
      ],
      project,
    );
    for (const name of PEERS) {
      const copies = walk(join(project, 'node_modules'), (p) =>
        p.endsWith(join(name, 'package.json')),
      );
      const versions = copies.map(
        (p) => JSON.parse(readFileSync(p, 'utf8')).version,
      );
      check(
        copies.length === 1,
        `${name} is installed once as a peer (${versions.join(', ') || 'missing'})`,
      );
    }
    await runApp(
      browser,
      project,
      undefined,
      'Vite app with the installed package',
    );
  }
} finally {
  await browser.close();
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
process.exit(failed ? 1 : 0);
