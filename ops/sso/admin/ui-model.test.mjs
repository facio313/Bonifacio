import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PAGE_SIZE,
  accountRequest,
  accountUpdate,
  applicationSummary,
  canReissue,
  distinguishApplications,
  filterUsers,
  paginateUsers,
  roleLabel,
  userMetrics,
} from './public/ui-model.js';

const applications = [
  { id: 'react', label: 'React' },
  { id: 'monitor', label: 'Monitor' },
  { id: 'garak', label: 'Garak' },
];

const users = [
  {
    username: 'chief',
    displayName: '최고 관리자',
    email: 'chief@example.com',
    role: 'chief-admin',
    applications: ['react', 'monitor', 'garak'],
    disabled: false,
  },
  {
    username: 'member',
    displayName: '일반 회원',
    email: 'member@example.com',
    role: 'user',
    applications: ['react', 'monitor', 'garak'],
    disabled: false,
  },
  {
    username: 'sleeping',
    displayName: '휴면 회원',
    email: 'sleeping@example.com',
    role: 'user',
    applications: [],
    disabled: true,
  },
];

test('admin directory metrics and role labels stay compact', () => {
  assert.deepEqual(userMetrics(users), {
    total: 3,
    active: 2,
    administrators: 1,
    disabled: 1,
  });
  assert.equal(roleLabel('chief-admin'), '최고 관리자');
  assert.equal(roleLabel('user'), '일반 사용자');
});

test('application summary exposes at most two labels and an overflow count', () => {
  assert.deepEqual(applicationSummary(users[1], applications), {
    labels: ['React', 'Monitor'],
    overflow: 1,
    total: 3,
  });
  assert.deepEqual(applicationSummary(users[0], applications), {
    labels: ['모든 서비스'],
    overflow: 0,
    total: 1,
  });
});

test('directory filtering covers identity, role, state, and implicit chief access', () => {
  assert.deepEqual(filterUsers(users, { query: 'MEMBER' }).map(({ username }) => username), ['member']);
  assert.deepEqual(filterUsers(users, { role: 'chief-admin' }).map(({ username }) => username), ['chief']);
  assert.deepEqual(filterUsers(users, { status: 'disabled' }).map(({ username }) => username), ['sleeping']);
  assert.deepEqual(
    filterUsers(users, { application: 'garak' }).map(({ username }) => username),
    ['member', 'chief'],
  );
});

test('pagination bounds rendered users even for a large directory', () => {
  const manyUsers = Array.from({ length: 103 }, (_, index) => ({
    ...users[1],
    username: `member-${String(index).padStart(3, '0')}`,
    displayName: `회원 ${String(index).padStart(3, '0')}`,
  }));
  const first = paginateUsers(manyUsers, 1);
  const last = paginateUsers(manyUsers, 99);
  assert.equal(first.users.length, PAGE_SIZE);
  assert.equal(last.page, 4);
  assert.equal(last.users.length, 13);
  assert.equal(last.end, 103);
});

test('renaming an account never replaces grants or state, including implicit chief grants', () => {
  const member = { ...users[1], disabled: true, applications: ['react', 'new-app'] };
  assert.deepEqual(accountUpdate(member, { ...member, displayName: ' 새 이름 ' }), { displayName: '새 이름' });
  assert.equal(accountUpdate(member, member), null);
  assert.deepEqual(accountUpdate(users[0], { ...users[0], displayName: '관리자', applications: [] }), {
    displayName: '관리자',
  });
  assert.deepEqual(accountUpdate(member, { ...member, disabled: false }), {
    displayName: member.displayName,
    role: 'user',
    disabled: false,
    applications: member.applications,
  });
});

test('only a different chief can reissue a privileged account and administrators can reissue ordinary accounts', () => {
  for (const role of ['user', 'admin', 'chief-admin']) {
    const actor = { username: 'actor', role };
    assert.equal(canReissue(actor, actor), false);
    assert.equal(canReissue(actor, { username: 'other', role: 'user' }), role !== 'user');
    for (const target of ['admin', 'chief-admin']) {
      assert.equal(canReissue(actor, { username: 'other', role: target }), role === 'chief-admin');
    }
  }
  assert.equal(canReissue(null, users[1]), false);
  assert.equal(canReissue(users[0], { username: 'other', role: 'unknown' }), false);
});

test('repeated catalog names are distinguishable without mutating the catalog or changing the destination', () => {
  const catalog = [
    { id: 'report', label: '보고서', href: '/team/' },
    { id: 'metrics', label: '보고서', href: '/metrics/' },
    { id: 'unique', label: '기타', href: '/etc/' },
  ];
  const labels = distinguishApplications(catalog);
  assert.deepEqual(labels.map(({ label }) => label), ['보고서 (report)', '보고서 (metrics)', '기타']);
  assert.equal(labels[0].href, '/team/');
  assert.equal(catalog[0].label, '보고서');
});

test('account requests reject sign-in redirects and ambiguous writes without retrying them', async (context) => {
  const responses = [
    new Response(null, { status: 302, headers: { Location: '/sso/' } }),
    new Response(null, { status: 401 }),
    new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }),
    Response.json({}),
    new Response('{', { headers: { 'Content-Type': 'application/json' } }),
    Response.json({ error: 'invalid_csrf' }, { status: 403 }),
    Response.json({ changed: true }),
  ];
  const mock = context.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.equal(options.redirect, 'manual');
    return responses.shift();
  });
  const submit = () => accountRequest('/example', (data) => data.changed === true, { method: 'POST', body: {} });
  await assert.rejects(submit, { login: true });
  await assert.rejects(submit, { login: true });
  for (let i = 0; i < 3; i++) await assert.rejects(submit, { uncertain: true });
  await assert.rejects(submit, { code: 'invalid_csrf', uncertain: false });
  assert.deepEqual(await submit(), { changed: true });
  assert.equal(mock.mock.callCount(), 7);
});
