import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, join } from 'node:path';
import {
  compileFirebaseHeaderRules,
  mergeHeaders,
  resolveFirebaseHeaders,
} from './firebase-headers.mjs';

const root = process.cwd();
const distDirectory = join(root, 'dist', 'trakify', 'browser');
const port = Number(process.env['PORT'] || 4201);

const build = spawnSync('pnpm exec ng build --configuration development --source-map=false', {
  cwd: root,
  stdio: 'inherit',
  shell: true,
});

if (build.status !== 0) {
  process.exit(build.status ?? 1);
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

const indexHtml = readFileSync(join(distDirectory, 'index.html'));
const firebaseConfig = JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8'));
const compiledHeaderRules = compileFirebaseHeaderRules(firebaseConfig.hosting?.headers ?? []);
const cache = new Map();

const server = http.createServer((request, response) => {
  const urlPath = (request.url || '/').split('?')[0];
  const resolvedPathname = urlPath === '/' ? '/index.html' : urlPath;
  const filePath = join(distDirectory, resolvedPathname);

  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    response.writeHead(
      200,
      mergeHeaders(
        { 'Content-Type': 'text/html; charset=utf-8' },
        resolveFirebaseHeaders(resolvedPathname, compiledHeaderRules),
      ),
    );
    response.end(indexHtml);
    return;
  }

  let entry = cache.get(filePath);
  if (!entry) {
    entry = {
      body: readFileSync(filePath),
      type: mimeTypes[extname(filePath)] || 'application/octet-stream',
    };
    cache.set(filePath, entry);
  }

  response.writeHead(
    200,
    mergeHeaders(
      { 'Content-Type': entry.type, 'Cache-Control': 'public, max-age=3600' },
      resolveFirebaseHeaders(resolvedPathname, compiledHeaderRules),
    ),
  );
  response.end(entry.body);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`E2E static server listening on http://localhost:${port}`);
});
