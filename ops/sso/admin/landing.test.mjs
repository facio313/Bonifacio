import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { prepareLandingAssets } from './landing-assets.mjs';
import { createLandingServer } from './landing.mjs';

const scriptPath = '/assets/index-abcd1234.js';
const script = Buffer.from('const service = "/내정보/";\n'.repeat(256));
let root;
let server;
let port;

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'bonifacio-landing-test-'));
  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'index.html'), '<html lang="ko">앱 목록</html>');
  await writeFile(join(root, scriptPath), script);
  await prepareLandingAssets(root);
  server = await createLandingServer(root);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  port = server.address().port;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (root) await rm(root, { recursive: true, force: true });
});

function request(path, headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ hostname: '127.0.0.1', port, path, headers, method }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

test('compresses built chunks ahead of time and honors available encoding preferences on GET and HEAD', async () => {
  for (const [accept, coding, decode] of [
    ['gzip, br', 'br', brotliDecompressSync],
    ['br;q=0.3, gzip;q=0.8', 'gzip', gunzipSync],
    ['gzip;q=0.1, identity;q=1', undefined, (body) => body],
    ['*;q=1, br;q=0', 'gzip', gunzipSync],
    ['br;q=0, gzip;q=0', undefined, (body) => body],
    ['', undefined, (body) => body],
  ]) {
    const headers = { 'Accept-Encoding': accept };
    const get = await request(scriptPath, headers);
    assert.equal(get.status, 200);
    assert.equal(get.headers['content-encoding'], coding);
    assert.equal(get.headers['content-length'], String(get.body.length));
    assert.equal(get.headers.vary, 'Accept-Encoding');
    assert.match(get.headers['cache-control'], /immutable/);
    assert.deepEqual(decode(get.body), script);

    const head = await request(scriptPath, headers, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.headers['content-length'], get.headers['content-length']);
    assert.equal(head.headers['content-encoding'], coding);
    assert.equal(head.body.length, 0);
  }
  const unacceptable = await request(scriptPath, { 'Accept-Encoding': '*;q=0' });
  assert.equal(unacceptable.status, 406);
  assert.equal(unacceptable.headers['cache-control'], 'no-store');
});

test('cached HTML revalidates but a changed single-app grant still redirects', async () => {
  const first = await request('/');
  assert.equal(first.status, 200);
  assert.match(first.headers['cache-control'], /no-cache/);
  const validators = { 'If-None-Match': '"previous", ' + first.headers.etag };
  const repeat = await request('/index.html?reload=1', validators);
  assert.equal(repeat.status, 304);
  assert.equal(repeat.body.length, 0);
  assert.equal(repeat.headers.etag, first.headers.etag);
  assert.equal((await request('/', { 'If-None-Match': '"old-content"' })).status, 200);

  for (const method of ['GET', 'HEAD']) {
    const redirect = await request('/', { ...validators, 'Remote-Groups': 'user,portfolio-v2,access-react' }, method);
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.location, '/react/');
    assert.equal(redirect.headers['cache-control'], 'no-store');
  }
});

test('login and logout revalidate distinct portfolio and account pages without embedding identity', async () => {
  const guest = await request('/');
  assert.doesNotMatch(guest.body.toString(), /data-view="portal"/);
  assert.match(guest.headers.vary, /Cookie/);
  const signed = await request('/index.html', {
    'Remote-User': 'member', 'Remote-Groups': 'user,portfolio-v2',
    'If-None-Match': guest.headers.etag,
  });
  assert.equal(signed.status, 200);
  assert.match(signed.body.toString(), /data-view="portal"/);
  assert.doesNotMatch(signed.body.toString(), /member/);
  assert.notEqual(signed.headers.etag, guest.headers.etag);
  const loggedOut = await request('/', { 'If-None-Match': signed.headers.etag });
  assert.equal(loggedOut.status, 200);
  assert.deepEqual(loggedOut.body, guest.body);
  const head = await request('/index.html', {}, 'HEAD');
  assert.equal(head.headers.etag, guest.headers.etag);
  assert.equal(head.headers['content-length'], String(guest.body.length));
  assert.equal(head.body.length, 0);
});

test('unavailable routes, private sidecars and unsupported methods do not serve the landing HTML', async () => {
  for (const path of ['/assets/retired-chunk.js', '/unregistered-site/', '/.representations/manifest.json',
    '/portal.html', '/.representations/portal.html']) {
    const missing = await request(path);
    assert.equal(missing.status, 404);
    assert.equal(missing.headers['cache-control'], 'no-store');
  }
  const page = await request('/missing-service/', { Accept: 'text/html' });
  assert.equal(page.status, 404);
  assert.match(page.body.toString(), /href="\/sso\/user\/"/);
  assert.match(page.body.toString(), /href="\/sso\/logout\?/);
  assert.doesNotMatch(page.body.toString(), /href="\/(?:#works)?"/);
  const post = await request('/', {}, 'POST');
  assert.equal(post.status, 405);
  assert.equal(post.headers.allow, 'GET, HEAD');
});
