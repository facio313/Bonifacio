import assert from 'node:assert/strict';
import { chmod, mkdtemp, mkdir, readFile, readdir, writeFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { normalizeEntry, readCatalog, saveCatalogEntry } from './catalog.mjs';
import { catalogAuthorize } from './catalog-auth.mjs';
import { publicLandingAssets } from './landing-assets.mjs';
import { UserStore, serializeUserDatabase, groupsForAssignment, normalizeGroups, assignmentFromWireGroups } from './lib.mjs';
import { createHandler, identity } from './server.mjs';

test('catalog persists applications, enforces cks ownership, and authorizes actual URL prefixes', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'bonifacio-catalog-'));
  process.env.APPLICATION_CATALOG_PATH = join(directory, 'catalog.json');
  const userDirectory = join(directory, 'current');
  await mkdir(userDirectory, { mode: 0o700 });
  const user = (name, groups) => ({ disabled: false, displayname: name, email: `${name}@example.com`, password: '$argon2id$v=19$m=65536,t=3,p=4$c2FsdA$ZGlnZXN0', groups });
  const database = { users: {
    cks: user('cks', ['user', 'admin', 'chief-admin', 'portfolio-v2']),
    other: user('other', ['user', 'admin', 'chief-admin', 'portfolio-v2']),
    member: user('member', ['user', 'portfolio-v2', 'access-react', 'access-pongdang']),
    denied: user('denied', ['user', 'portfolio-v2']),
  } };
  const path = join(userDirectory, 'users_database.yml');
  await writeFile(path, serializeUserDatabase(database), { mode: 0o600 });
  const store = new UserStore(path, { minimumWriteIntervalMs: 0 });
  const edgeSecret = 'catalog-test-only-edge-secret-32-bytes';
  const headersFor = (name) => ({
    'Remote-User': name, 'Remote-Name': name, 'Remote-Email': `${name}@example.com`,
    'Remote-Groups': database.users[name].groups.join(','), 'X-Portfolio-Edge-Secret': edgeSecret,
  });
  const server = createServer(createHandler({ store, edgeSecret }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const endpoint = `${base}/sso/user/api/applications`;
  try {
    await t.test('URL validation rejects executable, reserved, ambiguous and overlapping routes', () => {
      const entry = { id: 'sample', title: 'Sample', href: '/sample/', description: '' };
      const multiline = '첫 줄\n' + '가'.repeat(496);
      assert.equal(normalizeEntry({ ...entry, description: multiline.replace('\n', '\r\n') }).description, multiline);
      assert.throws(() => normalizeEntry({ ...entry, description: multiline + '가' }), /500자/);
      assert.throws(() => normalizeEntry({ ...entry, description: 'abc\x00def' }), /제어 문자/);
      assert.throws(() => normalizeEntry({ ...entry, title: '앱\n이름' }), /제어 문자/);
      for (const href of ['javascript:alert(1)', '//evil.example/', '/sso/', '/api/', '/react/', '/wgang/', '/nested/path/', '/sample/?x=1', '/sample/../sso/', 'https://user:pass@example.com/', 'http://example.com/', '/sample\\evil/']) {
        assert.throws(() => normalizeEntry({ ...entry, href }), `accepted ${href}`);
      }
      assert.equal(normalizeEntry({ ...entry, href: 'https://bonifacio.work/sample/' }).href, '/sample/');
      assert.equal(normalizeEntry({ ...entry, href: 'https://example.com/docs' }).href, 'https://example.com/docs');
    });
    await t.test('UTF-8 identity bytes cross the broker once and names still match exactly', async () => {
      const author = database.users.other;
      const original = author.displayname;
      try {
        for (const name of ['Other', '김하늘', 'Renée', '佐藤 민']) {
          author.displayname = name;
          await writeFile(path, serializeUserDatabase(database));
          const bytes = Buffer.from(name, 'utf8').toString('latin1');
          const headers = { ...headersFor('other'), 'Remote-Name': bytes };
          const response = { writeHead(status, values) {
            assert.equal(status, 200);
            assert.equal(values['remote-name'], bytes);
            return { end() {} };
          } };
          await catalogAuthorize({ headers: { 'x-original-url': 'https://bonifacio.work/pongdang/' } }, response, {
            store, identity, fetchAuth: async () => new Response(null, { headers }),
          });
          for (const api of ['user/api/session', 'admin/api/users', 'user/api/applications']) {
            const result = await fetch(base + '/sso/' + api, { headers });
            assert.equal(result.status, 200);
            const data = await result.json();
            if (data.actor || data.profile) assert.equal((data.actor ?? data.profile).displayName, name);
          }
        }
        assert.equal((await fetch(endpoint, { headers: headersFor('other') })).status, 403);
        const malformed = { ...headersFor('other'), 'Remote-Name': '\xc3(' };
        assert.equal((await fetch(endpoint, { headers: malformed })).status, 401);
      } finally {
        author.displayname = original;
        await writeFile(path, serializeUserDatabase(database));
      }
    });
    await t.test('anonymous and forged requests cannot list or write the catalog', async () => {
      assert.equal((await fetch(endpoint)).status, 401);
      assert.equal((await fetch(endpoint, { headers: { ...headersFor('cks'), 'Remote-Email': 'forged@example.com' } })).status, 403);
      assert.equal((await fetch(endpoint, { method: 'POST', headers: headersFor('cks') })).status, 403);
      assert.equal((await fetch(`${base}/internal/catalog/authz`)).status, 401);
    });
    await t.test('cks adds a persistent application; other chief admins and stale writes are rejected', async () => {
      const initial = await (await fetch(endpoint, { headers: headersFor('cks') })).json();
      assert.equal(initial.canManage, true);
      assert.equal(initial.entries[0].id, 'pongdang');
      assert.equal(initial.role, 'chief-admin');
      assert.ok(initial.accessibleApplicationIds.includes('monitor'));
      const entry = { id: 'sample', title: '새 앱', href: '/different-url/', description: '설명\n둘째 줄' };
      async function post(name, revision = initial.revision) {
        const session = await fetch(`${base}/sso/user/api/session`, { headers: headersFor(name) });
        const token = (await session.json()).csrfToken;
        return fetch(endpoint, { method: 'POST', headers: {
          ...headersFor(name), Origin: 'https://bonifacio.work', 'Content-Type': 'application/json',
          Cookie: session.headers.get('set-cookie').split(';')[0], 'X-CSRF-Token': token, 'If-Match': revision,
        }, body: JSON.stringify(entry) });
      }
      assert.equal((await post('other')).status, 403);
      const response = await post('cks');
      assert.equal(response.status, 201);
      const result = await response.json();
      assert.deepEqual(readCatalog().entries.at(-1), entry);
      assert.equal(result.role, 'chief-admin');
      assert.ok(result.accessibleApplicationIds.includes('sample'));
      assert.equal((await stat(process.env.APPLICATION_CATALOG_PATH)).mode & 0o777, 0o600);
      assert.equal((await post('cks')).status, 409);
      assert.equal((await post('cks', result.revision)).status, 409);
      assert.deepEqual(groupsForAssignment('user', ['pongdang', 'sample']), ['user', 'portfolio-v2', 'access-pongdang', 'access-sample']);
      assert.throws(() => normalizeGroups(['user', 'portfolio-v2', 'access-sample', 'access-pongdang']));
      assert.throws(() => normalizeGroups(['user', 'portfolio-v2', 'access-unregistered']));
      assert.equal(assignmentFromWireGroups(['user', 'developer']).applications.includes('sample'), false);
      const session = await (await fetch(`${base}/sso/admin/api/session`, { headers: headersFor('cks') })).json();
      assert.ok(session.authorization.applications.some(({ id }) => id === 'sample'));
      await saveCatalogEntry({ id: 'external', title: 'External', href: 'https://example.com/', description: '' }, result.revision);
      assert.throws(() => groupsForAssignment('user', ['external']));
    });
    await t.test('directory distinguishes verified grants, implicit chief access and external links', async () => {
      const directoryFor = async (name) => (await fetch(endpoint, { headers: headersFor(name) })).json();
      const member = await directoryFor('member');
      assert.equal(member.role, 'user');
      assert.equal(member.canManage, false);
      assert.deepEqual(member.accessibleApplicationIds, ['react', 'pongdang']);
      assert.equal(member.redirect, null);
      assert.ok(member.entries.some(({ id }) => id === 'external'));
      assert.deepEqual((await directoryFor('denied')).accessibleApplicationIds, []);
      const chief = await directoryFor('other');
      assert.ok(chief.accessibleApplicationIds.includes('sample'));
      assert.ok(!chief.accessibleApplicationIds.includes('external'));
      assert.equal(chief.canManage, false);
    });
    await t.test('self-service links use the configured internal destination for each grant', async () => {
      const session = await (await fetch(`${base}/sso/user/api/session`, { headers: headersFor('cks') })).json();
      assert.equal(session.applications.find(({ id }) => id === 'sample').href, '/different-url/');
      assert.equal(session.applications.find(({ id }) => id === 'react').href, '/react/');
      assert.ok(!session.applications.some(({ id }) => id === 'external'));
    });
    await t.test('public portfolio reads omit identity and leave account and product authorization in place', async () => {
      const script = '/assets/index-abcd1234.js';
      const styles = '/assets/index-Az12_34-.css';
      const publicAssets = publicLandingAssets({
        '/index.html': {}, [script]: {}, [styles]: {}, [script + '.map']: {}, '/assets/private.json': {},
      });
      async function check(path, method = 'GET', cookie, status = 401) {
        const headers = {
          'x-original-url': 'https://bonifacio.work' + path, 'x-original-method': method, cookie,
          'remote-user': 'ignored', 'remote-groups': 'ignored',
        };
        const result = {
          calls: 0,
          writeHead(code, values) { this.code = code; this.headers = values; return this; },
          end() {},
        };
        await catalogAuthorize({ headers }, result, {
          store, identity, publicAssets,
          fetchAuth: async () => {
            result.calls++;
            return new Response(null, { status, headers: headersFor('member') });
          },
        });
        return result;
      }
      for (const method of ['GET', 'HEAD']) {
        for (const path of ['/', '/?from=cv', '/index.html', script + '?v=1', styles]) {
          const guest = await check(path, method);
          assert.equal(guest.code, 200, path);
          assert.equal(guest.calls, 0);
          assert.deepEqual(guest.headers, { 'Cache-Control': 'no-store' });
          const stale = await check(path, method, 'expired');
          assert.equal(stale.code, 200);
          assert.deepEqual(stale.headers, guest.headers);
        }
      }
      const member = await check('/', 'GET', 'session', 200);
      assert.equal(member.headers['remote-user'], 'member');
      assert.equal(member.headers['remote-groups'], 'user,portfolio-v2,access-react,access-pongdang');
      assert.equal((await check('/index.html', 'GET', 'session', 403)).code, 403);
      assert.equal((await check('/', 'GET', 'session', 500)).code, 503);
      for (const path of ['/sso/user/', '/sso/admin/', '/sso/user/api/applications', '/api/', '/react/', '/pongdang/',
        '/assets/private.json', script + '.map', '/assets/other-abcd1234.js', '/other/../index.html', '/index.html/']) {
        assert.equal((await check(path)).code, 401, path);
      }
      for (const path of ['/', '/index.html', script]) assert.equal((await check(path, 'POST')).code, 401);
    });
    await t.test('authorization checks active database grants and projects old product headers', async () => {
      async function authorize(name, url, status = 200, groups) {
        let authUrl;
        const response = { status: 0, headers: {}, writeHead(status, headers = {}) { this.status = status; this.headers = headers; return this; }, end() { return this; } };
        await catalogAuthorize({ headers: { 'x-original-url': `https://bonifacio.work${url}`, cookie: 'test-session' } }, response, {
          store, identity,
          fetchAuth: async (target, options) => {
            assert.equal(target, 'http://127.0.0.1:9091/api/authz/auth-request');
            authUrl = options.headers['X-Original-URL'];
            return new Response(null, { status, headers: { ...headersFor(name), ...(groups ? { 'Remote-Groups': groups } : {}) } });
          },
        });
        return { ...response, authUrl };
      }
      assert.equal((await authorize('member', '/pongdang/api/data')).status, 200);
      assert.equal((await authorize('member', '/pongdang/api/data')).authUrl, 'https://bonifacio.work/sso/user/');
      assert.equal((await authorize('denied', '/pongdang/')).status, 403);
      assert.equal((await authorize('cks', '/different-url/')).status, 200);
      assert.equal((await authorize('member', '/different-url/')).status, 403);
      assert.equal((await authorize('member', '/react/')).headers['remote-groups'], 'user,portfolio-v2,access-react');
      for (const path of ['/blog/api/author', '/blog/api/author/session', '/blog/api/author/posts']) {
        const author = await authorize('member', path);
        assert.equal(author.headers['remote-groups'], 'user,portfolio-v2,access-react');
        assert.equal(author.authUrl, `https://bonifacio.work${path}`);
      }
      assert.equal((await authorize('member', '/blog/api/authoring')).headers['remote-groups'], 'user,portfolio-v2,access-react,access-pongdang');
      assert.equal((await authorize('member', '/sso/user/')).headers['remote-groups'], 'user,portfolio-v2,access-react,access-pongdang');
      assert.equal((await authorize('member', '/pongdang/%2fapi')).status, 403);
      const anonymous = await authorize('member', '/pongdang/', 401);
      assert.equal(anonymous.status, 401);
      assert.match(anonymous.headers.Location, /rd=https%3A%2F%2Fbonifacio.work%2Fpongdang%2F/);
      await assert.rejects(authorize('member', '/pongdang/', 200, 'user,portfolio-v2,access-pongdang'));
      await assert.rejects(authorize('member', '/react/', 200, 'user,portfolio-v2,access-unregistered'));
      database.users.member.disabled = true;
      await writeFile(path, serializeUserDatabase(database), { mode: 0o600 });
      await assert.rejects(authorize('member', '/pongdang/'));
    });
    await t.test('name-only edits keep disabled state and every runtime grant on the locked record', async () => {
      const headers = headersFor('other');
      const api = `${base}/sso/admin/api`;
      const session = await fetch(`${api}/session`, { headers });
      const assigned = structuredClone(database);
      assigned.users.member.groups.push('access-sample');
      await writeFile(path, serializeUserDatabase(assigned));
      const list = await (await fetch(`${api}/users`, { headers })).json();
      assert.ok(list.authorization.applications.some(({ id }) => id === 'sample'));
      const member = list.users.find(({ username }) => username === 'member');
      assert.deepEqual(member.applications, ['react', 'pongdang', 'sample']);
      const response = await fetch(`${api}/users/member`, {
        method: 'PATCH', headers: {
          ...headers, Origin: 'https://bonifacio.work', 'Content-Type': 'application/json',
          Cookie: session.headers.get('set-cookie').split(';')[0],
          'X-CSRF-Token': (await session.json()).csrfToken, 'If-Match': list.revision,
        }, body: JSON.stringify({ displayName: '수정한 이름' }),
      });
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).user, { ...member, displayName: '수정한 이름' });
      assert.deepEqual((await store.read()).users.member, { ...assigned.users.member, displayname: '수정한 이름' });
    });
    await t.test('read snapshots track database contents, file permissions and the current grant catalog', async () => {
      database.users.member.groups.push('access-sample');
      const source = serializeUserDatabase(database);
      await writeFile(path, source);
      const snapshot = await store.readVersioned();
      snapshot.database.users.member.groups.pop();
      assert.deepEqual((await store.read()).users.member.groups, database.users.member.groups);

      await chmod(path, 0o644);
      await assert.rejects(store.read(), { code: 'unsafe_database' });
      await chmod(path, 0o600);
      await writeFile(path, 'users: []');
      await assert.rejects(store.read(), { code: 'invalid_database' });
      await writeFile(path, source);

      const catalogSource = JSON.stringify(readCatalog().entries);
      await writeFile(process.env.APPLICATION_CATALOG_PATH, 'invalid json');
      await assert.rejects(store.read(), { status: 503 });
      await writeFile(process.env.APPLICATION_CATALOG_PATH, catalogSource);
      assert.equal((await store.readVersioned()).revision, snapshot.revision);
      const reduced = readCatalog().entries.filter(({ id }) => id !== 'sample');
      await writeFile(process.env.APPLICATION_CATALOG_PATH, JSON.stringify(reduced));
      await assert.rejects(store.read(), { code: 'invalid_database' });
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    delete process.env.APPLICATION_CATALOG_PATH;
    await rm(directory, { recursive: true, force: true });
  }
});

test('broker reports an unavailable authority and releases responses when identity validation fails', async () => {
  const request = { headers: { 'x-original-url': 'https://bonifacio.work/react/' } };
  const response = {
    writeHead(status, headers) { this.status = status; this.headers = headers; return this; },
    end() {},
  };
  await catalogAuthorize(request, response, {
    identity,
    fetchAuth: async () => { throw new Error('unavailable'); },
  });
  assert.equal(response.status, 503);
  assert.deepEqual(response.headers, { 'Cache-Control': 'no-store' });

  let cancelled = false;
  const stream = new ReadableStream({ cancel() { cancelled = true; } });
  await assert.rejects(catalogAuthorize(request, response, {
    identity,
    fetchAuth: async () => new Response(stream),
  }), { code: 'authentication_required' });
  assert.equal(cancelled, true);
});

test('registration rejects unreadable serialized URLs and oversized UTF-8 catalogs before replacing the file', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'bonifacio-catalog-limit-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'catalog.json');
  const entries = [...readCatalog(path).entries];
  const serialize = (value) => JSON.stringify(value, null, 2) + '\n';
  function largeEntry() {
    const id = 'app' + entries.length;
    return { id, title: id, href: `https://example.com/${id}/${'a'.repeat(1800)}`, description: '한'.repeat(500) };
  }
  while (Buffer.byteLength(serialize([...entries, largeEntry()])) <= 256 * 1024) {
    entries.push(largeEntry());
  }
  assert.ok(entries.length < 100);
  const source = serialize(entries);
  await writeFile(path, source, { mode: 0o600 });
  const { revision } = readCatalog(path);
  await assert.rejects(saveCatalogEntry(largeEntry(), revision, path), { status: 413 });
  const expandedUrl = { ...largeEntry(), href: `https://example.com/${'한'.repeat(240)}` };
  await assert.rejects(saveCatalogEntry(expandedUrl, revision, path), { status: 400 });
  assert.equal(await readFile(path, 'utf8'), source);
  assert.equal(readCatalog(path).revision, revision);
  assert.deepEqual(await readdir(directory), ['catalog.json']);
});
