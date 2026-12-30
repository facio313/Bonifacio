// Local read-only fixture. Never use the operator's data, identity headers or secrets.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.PORTFOLIO_BRANCH !== 'dev' || process.env.PORTFOLIO_AUTH_MODE !== 'local') {
  throw new Error('Use npm run preview:accounts on dev');
}
const directory = mkdtempSync(join(tmpdir(), 'bonifacio-preview-'));
process.on('exit', () => rmdirSync(directory));
process.env.APPLICATION_CATALOG_PATH = join(directory, 'catalog.json');
process.env.USERS_DATABASE_PATH = join(directory, 'users.yml');
const { createHandler } = await import('../ops/sso/admin/server.mjs');
const { createLandingServer } = await import('../ops/sso/admin/landing.mjs');
const landing = await createLandingServer(fileURLToPath(new URL('../dist/', import.meta.url)));
const actor = {
  displayname: '읽기 전용 미리보기', email: 'preview@example.invalid', disabled: false,
  groups: ['user', 'admin', 'portfolio-v2', 'access-react', 'access-vue'],
};
const database = { users: {
  preview: actor,
  member: { ...actor, displayname: '예시 사용자', email: 'member@example.invalid', groups: ['user', 'portfolio-v2'] },
} };
const store = {
  read: async () => database,
  readVersioned: async () => ({ database, revision: '0'.repeat(64) }),
};
const edgeSecret = randomBytes(32).toString('hex');
const account = createHandler({ store, edgeSecret });

const accountPages = new Set([
  '/sso/user/', '/sso/user/user.html', '/sso/user/user.js', '/sso/user/ui-model.js', '/sso/user/user.css',
  '/sso/user/api/session', '/sso/user/api/applications',
  '/sso/admin/', '/sso/admin/index.html', '/sso/admin/admin.js', '/sso/admin/ui-model.js', '/sso/admin/admin.css',
  '/sso/admin/api/session', '/sso/admin/api/users', '/sso/admin/api/editor-access',
]);
const server = createServer((request, response) => {
  if (request.headers.host !== address || request.method !== 'GET') {
    response.writeHead(403).end();
    return;
  }
  Object.assign(request.headers, {
    'remote-user': 'preview', 'remote-email': actor.email,
    'remote-name': Buffer.from(actor.displayname).toString('latin1'),
    'remote-groups': actor.groups.join(','),
  });
  const route = request.url.split('?', 1)[0];
  if (accountPages.has(route)) {
    request.url = route;
    request.headers['x-portfolio-edge-secret'] = edgeSecret;
    return account(request, response);
  }
  landing.emit('request', request, response);
});
let address;
server.listen(0, '127.0.0.1', () => {
  address = '127.0.0.1:' + server.address().port;
  console.log('읽기 전용 미리보기입니다. 실제 비밀번호를 입력하지 마세요.');
  for (const path of ['/', '/sso/user/', '/sso/admin/']) console.log('http://' + address + path);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
