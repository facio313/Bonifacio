import { open } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { portalName, readLandingManifest, representationDirectory } from './landing-assets.mjs';
import { landingRedirect } from './landing-redirect.mjs';

const types = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const missingPage = Buffer.from(`<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>페이지를 찾을 수 없습니다 · Bonifacio</title><main>
<h1>페이지를 찾을 수 없습니다</h1>
<p>주소를 확인하거나 내 정보에서 이용할 수 있는 서비스를 찾아보세요.</p>
<a href="/sso/user/">내 정보와 서비스 목록</a> · <a href="/sso/logout?rd=https%3A%2F%2Fbonifacio.work%2F">로그아웃</a>
</main></html>`);

function selectEncoding(header, entry) {
  const weights = new Map();
  for (const part of (header ?? '').toLowerCase().split(',')) {
    const match = /^\s*(br|gzip|identity|\*)\s*(?:;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/.exec(part);
    if (match) weights.set(match[1], Number(match[2] ?? 1));
  }
  // An implicit identity is acceptable as a fallback. An explicit identity
  // preference competes by weight alongside supported compressed variants.
  let best = null;
  let bestWeight = 0;
  for (const coding of ['br', 'gzip', 'identity']) {
    if (!Object.hasOwn(entry, coding)) continue;
    const weight = weights.get(coding) ?? (coding === 'identity' ? 0 : weights.get('*') ?? 0);
    if (weight > bestWeight) {
      best = coding;
      bestWeight = weight;
    }
  }
  if (best) return best;
  return (weights.get('identity') ?? weights.get('*')) === 0 ? null : 'identity';
}

export async function createLandingServer(root) {
  const manifest = await readLandingManifest(root);
  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    const redirect = landingRedirect(request.method, pathname, request.headers['remote-groups']);
    if (redirect) {
      response.writeHead(302, {
        'Content-Length': '0', Location: redirect, 'Referrer-Policy': 'same-origin',
      }).end();
      return;
    }

    const name = pathname === '/' ? '/index.html' : pathname;
    if (!Object.hasOwn(manifest, name)) {
      if (!name.startsWith('/assets/') && request.headers.accept?.includes('text/html')) {
        response.writeHead(404, { 'Content-Type': types['.html'], 'Content-Length': missingPage.length });
        response.end(request.method === 'HEAD' ? undefined : missingPage);
      } else {
        response.writeHead(404).end();
      }
      return;
    }
    const isIndex = name === '/index.html';
    const portal = isIndex && request.headers['remote-user'] && request.headers['remote-groups'];
    const entry = portal ? manifest[name].portal : manifest[name];
    response.setHeader('Vary', isIndex ? 'Accept-Encoding, Cookie' : 'Accept-Encoding');
    const encoding = selectEncoding(request.headers['accept-encoding'], entry);
    if (!encoding) {
      response.writeHead(406).end();
      return;
    }

    const cache = /^\/assets\/.+-[\w-]{8,}\.[\w.]+$/.test(name)
      ? 'private, max-age=31536000, immutable' : 'private, no-cache';
    const headers = { 'Cache-Control': cache, ETag: entry.etag };
    const validators = (request.headers['if-none-match'] ?? '').split(',');
    if (validators.some((value) => value.trim() === '*' || value.trim().replace(/^W\//, '') === entry.etag.slice(2))) {
      response.writeHead(304, headers).end();
      return;
    }
    headers['Content-Type'] = types[extname(name)] ?? 'application/octet-stream';
    headers['Content-Length'] = entry[encoding];
    if (encoding !== 'identity') headers['Content-Encoding'] = encoding;
    if (request.method === 'HEAD') {
      response.writeHead(200, headers).end();
      return;
    }

    const fileName = portal ? portalName : name;
    const path = encoding === 'identity'
      ? join(root, portal ? representationDirectory : '', fileName)
      : join(root, representationDirectory, fileName + '.' + encoding);
    try {
      // Open before sending 200 so a broken image doesn't return a partial success.
      const file = await open(path);
      response.writeHead(200, headers);
      await pipeline(file.createReadStream(), response);
    } catch (error) {
      if (!response.headersSent && !response.destroyed) {
        console.error('Could not serve landing build artifact', name, error.code);
        response.writeHead(500).end();
      } else {
        response.destroy();
      }
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = fileURLToPath(new URL('../../../dist/', import.meta.url));
  const server = await createLandingServer(root);
  server.listen(Number.parseInt(process.env.PORT ?? '80', 10), process.env.LANDING_HOST ?? '0.0.0.0');
}
