import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { constants as fileConstants, readFileSync } from 'node:fs';
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  stat,
  unlink,
} from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import YAML from 'yaml';
import { catalogApplications, readCatalog } from './catalog.mjs';

const USERNAME = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const GROUP = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ARGON2ID = /^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/;
const PASSWORD_MIN_LENGTH = 4;
const CHOSEN_PASSWORD_MIN_LENGTH = 14;
const PASSWORD_MAX_LENGTH = 128;
const PASSWORD_PROMPT = 'Enter Password:';
const HASH_PASSWORD_COMMAND = [
  'stty cols 160 rows 40',
  'exec "$SSO_AUTHELIA_BINARY" crypto hash generate argon2 --no-confirm --variant argon2id --iterations 3 --memory 65536 --parallelism 4 --key-size 32 --salt-size 16',
].join('; ');
const VERIFY_PASSWORD_COMMAND = [
  'stty cols 160 rows 40',
  'exec "$SSO_AUTHELIA_BINARY" crypto hash validate -- "$SSO_PASSWORD_DIGEST"',
].join('; ');

function loadRoleContract() {
  let value;
  try {
    value = JSON.parse(
      readFileSync(new URL('../role-contract.json', import.meta.url), 'utf8'),
    );
  } catch {
    throw new Error('The central SSO role contract cannot be loaded.');
  }
  const expectedRoles = ['user', 'admin', 'chief-admin'];
  const expectedApplications = [
    ['react', 'access-react'],
    ['vue', 'access-vue'],
    ['dukkeobi', 'access-dukkeobi'],
    ['ddit-finalproject', 'access-ddit-finalproject'],
    ['monitor', 'access-monitor'],
    ['pilgrimage', 'access-pilgrimage'],
    ['multtara', 'access-multtara'],
    ['feelmyrythm', 'access-feelmyrythm'],
    ['garak', 'access-garak'],
  ];
  if (
    !plainObject(value)
    || value.version !== 2
    || value.header !== 'Remote-Groups'
    || value.separator !== ','
    || value.administratorRole !== 'admin'
    || value.globalAdministratorRole !== 'chief-admin'
    || value.hierarchy !== 'prefix'
    || value.markerGroup !== 'portfolio-v2'
    || value.applicationGroupPrefix !== 'access-'
    || !Array.isArray(value.roles)
    || value.roles.length !== expectedRoles.length
    || value.roles.some((role, index) => role !== expectedRoles[index])
    || !Array.isArray(value.applications)
    || value.applications.length !== expectedApplications.length
    || value.applications.some((application, index) => (
      !plainObject(application)
      || Object.keys(application).sort().join(',') !== 'group,id,label'
      || application.id !== expectedApplications[index][0]
      || application.group !== expectedApplications[index][1]
      || typeof application.label !== 'string'
      || !application.label
    ))
  ) {
    throw new Error('The central SSO role contract is invalid.');
  }
  return Object.freeze({
    ...value,
    roles: Object.freeze([...value.roles]),
    applications: Object.freeze(
      value.applications.map((application) => Object.freeze({ ...application })),
    ),
  });
}

export const ROLE_CONTRACT = loadRoleContract();
export const ROLE_NAMES = ROLE_CONTRACT.roles;
export const ADMIN_ROLE = ROLE_CONTRACT.administratorRole;
export const CHIEF_ADMIN_ROLE = ROLE_CONTRACT.globalAdministratorRole;
export const CONTRACT_MARKER_GROUP = ROLE_CONTRACT.markerGroup;
const ALLOWED_ROLES = new Set(ROLE_NAMES);
export let APPLICATIONS;
let applicationIndex;
export function refreshApplications(catalog = readCatalog()) {
  if (applicationIndex?.revision !== catalog.revision) {
    APPLICATIONS = Object.freeze([
      ...ROLE_CONTRACT.applications,
      ...catalogApplications(catalog).map((app) => Object.freeze(app)),
    ]);
    applicationIndex = {
      revision: catalog.revision,
      applications: APPLICATIONS,
      byId: new Map(APPLICATIONS.map((app) => [app.id, app])),
      byGroup: new Map(APPLICATIONS.map((app) => [app.group, app])),
    };
  }
  return applicationIndex;
}
refreshApplications();

const LEGACY_ROLE_GROUPS = Object.freeze([
  Object.freeze(['user']),
  Object.freeze(['user', 'developer']),
  Object.freeze(['user', 'developer', 'admin']),
]);

export class AdminError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AdminError';
    this.status = status;
    this.code = code;
  }
}

function plainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function cleanText(value, field, maxLength = 120) {
  if (typeof value !== 'string') {
    throw new AdminError(400, 'invalid_input', `${field} 형식이 올바르지 않습니다.`);
  }
  const clean = value.trim();
  if (!clean || clean.length > maxLength || /[\u0000-\u001f\u007f]/.test(clean)) {
    throw new AdminError(400, 'invalid_input', `${field} 형식이 올바르지 않습니다.`);
  }
  return clean;
}

export function normalizeUsername(value) {
  const username = cleanText(value, '아이디', 64).toLowerCase();
  if (!USERNAME.test(username)) {
    throw new AdminError(
      400,
      'invalid_username',
      '아이디는 영문 소문자 또는 숫자로 시작하고 영문 소문자, 숫자, _ 및 -만 사용할 수 있습니다.',
    );
  }
  return username;
}

export function normalizeEmail(value) {
  const email = cleanText(value, '이메일', 254).toLowerCase();
  if (
    email.includes(' ') ||
    email.split('@').length !== 2 ||
    !/^[^@]+@[^@]+\.[^@]+$/.test(email)
  ) {
    throw new AdminError(400, 'invalid_email', '유효한 이메일 주소를 입력하세요.');
  }
  return email;
}

export function normalizeDisplayName(value) {
  return cleanText(value, '표시 이름');
}

export function normalizePassword(value, field = '새 비밀번호', minimumLength = PASSWORD_MIN_LENGTH) {
  if (typeof value !== 'string') {
    throw new AdminError(400, 'invalid_password', `${field} 형식이 올바르지 않습니다.`);
  }
  const length = Array.from(value).length;
  if (
    length < minimumLength ||
    length > PASSWORD_MAX_LENGTH ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    throw new AdminError(
      400,
      'invalid_password',
      `${field}는 ${minimumLength}자 이상 ${PASSWORD_MAX_LENGTH}자 이하이며 제어 문자를 포함할 수 없습니다.`,
    );
  }
  return value;
}

export function normalizeChosenPassword(value, field = '새 비밀번호') {
  const password = normalizePassword(value, field, CHOSEN_PASSWORD_MIN_LENGTH);
  if (
    !/[a-z]/.test(password)
    || !/[0-9]/.test(password)
    || !/[\p{P}\p{S}]/u.test(password)
  ) {
    throw new AdminError(
      400,
      'invalid_password',
      `${field}는 ${CHOSEN_PASSWORD_MIN_LENGTH}자 이상 ${PASSWORD_MAX_LENGTH}자 이하이며 영문 소문자, 숫자, 특수문자를 각각 하나 이상 포함해야 합니다.`,
    );
  }
  return password;
}

export function normalizeRole(
  value,
  {
    status = 400,
    code = 'invalid_role',
    message = '중앙 역할이 올바르지 않습니다.',
  } = {},
) {
  const fail = () => {
    throw new AdminError(status, code, message);
  };
  if (
    typeof value !== 'string'
    || value !== value.trim().toLowerCase()
    || !GROUP.test(value)
    || !ALLOWED_ROLES.has(value)
  ) fail();
  return value;
}

export function normalizeApplications(
  value,
  role,
  {
    status = 400,
    code = 'invalid_applications',
    message = '앱 접근 권한 구성이 올바르지 않습니다.',
  } = {},
  index = refreshApplications(),
) {
  const fail = () => {
    throw new AdminError(status, code, message);
  };
  if (!Array.isArray(value)) fail();
  if (role === CHIEF_ADMIN_ROLE) {
    if (value.length !== 0) fail();
    return [];
  }
  const selected = new Set();
  for (const item of value) {
    if (
      typeof item !== 'string'
      || item !== item.trim().toLowerCase()
      || !index.byId.has(item)
      || selected.has(item)
    ) fail();
    selected.add(item);
  }
  const applications = index.applications
    .map((application) => application.id)
    .filter((id) => selected.has(id));
  if (
    applications.length !== value.length
    || applications.some((id, index) => id !== value[index])
  ) fail();
  return applications;
}

export function groupsForAssignment(roleValue, applicationValues, index = refreshApplications()) {
  const role = normalizeRole(roleValue);
  const applications = normalizeApplications(applicationValues, role, undefined, index);
  return [
    ...ROLE_NAMES.slice(0, ROLE_NAMES.indexOf(role) + 1),
    CONTRACT_MARKER_GROUP,
    ...applications.map((id) => index.byId.get(id).group),
  ];
}

export function normalizeGroups(
  value,
  {
    status = 400,
    code = 'invalid_groups',
    message = '중앙 역할 및 앱 접근 권한 구성이 올바르지 않습니다.',
  } = {},
  index = refreshApplications(),
) {
  const fail = () => {
    throw new AdminError(status, code, message);
  };
  if (!Array.isArray(value) || value.length === 0) fail();
  const seen = new Set();
  for (const item of value) {
    if (
      typeof item !== 'string'
      || item !== item.trim().toLowerCase()
      || !GROUP.test(item)
      || seen.has(item)
      || (
        !ALLOWED_ROLES.has(item)
        && item !== CONTRACT_MARKER_GROUP
        && !index.byGroup.has(item)
      )
    ) fail();
    seen.add(item);
  }
  const roleGroups = value.filter((group) => ALLOWED_ROLES.has(group));
  if (roleGroups.length === 0) fail();
  const role = roleGroups[roleGroups.length - 1];
  const applicationIds = value
    .filter((group) => index.byGroup.has(group))
    .map((group) => index.byGroup.get(group).id);
  let expected;
  try {
    expected = groupsForAssignment(role, applicationIds, index);
  } catch {
    fail();
  }
  if (
    value.length !== expected.length
    || value.some((group, index) => group !== expected[index])
  ) fail();
  return value;
}

export function assignmentFromGroups(value, options = {}, index = refreshApplications()) {
  const groups = normalizeGroups(value, options, index);
  const role = [...groups].reverse().find((group) => ALLOWED_ROLES.has(group));
  const applications = groups
    .filter((group) => index.byGroup.has(group))
    .map((group) => index.byGroup.get(group).id);
  return { role, applications, groups: [...groups] };
}

function legacyAssignment(value, index) {
  if (!Array.isArray(value)) return null;
  const legacyIndex = LEGACY_ROLE_GROUPS.findIndex((candidate) => (
    candidate.length === value.length
    && candidate.every((group, index) => group === value[index])
  ));
  if (legacyIndex < 0) return null;
  if (legacyIndex === 2) {
    const groups = groupsForAssignment(CHIEF_ADMIN_ROLE, [], index);
    return { role: CHIEF_ADMIN_ROLE, applications: [], groups, wireGroups: [...value] };
  }
  const applications = ROLE_CONTRACT.applications
    .map((application) => application.id)
    .filter((id) => legacyIndex === 1 || id !== 'monitor');
  const groups = groupsForAssignment('user', applications, index);
  return { role: 'user', applications, groups, wireGroups: [...value] };
}

export function assignmentFromWireGroups(value, options = {}, index = refreshApplications()) {
  try {
    const assignment = assignmentFromGroups(value, options, index);
    return { ...assignment, wireGroups: [...assignment.groups], legacy: false };
  } catch (canonicalError) {
    const legacy = legacyAssignment(value, index);
    if (legacy) return { ...legacy, legacy: true };
    throw canonicalError;
  }
}

export function normalizeStoredGroups(value, options = {}, index = refreshApplications()) {
  try {
    return normalizeGroups(value, options, index);
  } catch (canonicalError) {
    const legacy = legacyAssignment(value, index);
    if (legacy) return legacy.groups;
    throw canonicalError;
  }
}

function normalizeRecord(username, value, index) {
  if (!plainObject(value)) {
    throw new AdminError(500, 'invalid_database', `${username} 사용자 레코드가 올바르지 않습니다.`);
  }
  const allowedFields = new Set(['disabled', 'displayname', 'password', 'email', 'groups']);
  if (Object.keys(value).some((field) => !allowedFields.has(field)) || typeof value.disabled !== 'boolean') {
    throw new AdminError(500, 'invalid_database', `${username} 사용자 필드가 올바르지 않습니다.`);
  }
  if (typeof value.password !== 'string' || !ARGON2ID.test(value.password)) {
    throw new AdminError(500, 'invalid_database', `${username} 사용자의 비밀번호 해시가 올바르지 않습니다.`);
  }
  return {
    disabled: value.disabled,
    displayname: normalizeDisplayName(value.displayname),
    password: value.password,
    email: normalizeEmail(value.email),
    groups: normalizeStoredGroups(value.groups, {
      status: 500,
      code: 'invalid_database',
      message: `${username} 사용자의 중앙 역할 및 앱 접근 권한 구성이 올바르지 않습니다.`,
    }, index),
  };
}

export function parseUserDatabase(source, index = refreshApplications()) {
  let document;
  try {
    document = YAML.parseDocument(source, { maxAliasCount: 0, uniqueKeys: true });
  } catch {
    throw new AdminError(500, 'invalid_database', '사용자 데이터베이스를 읽을 수 없습니다.');
  }
  if (document.errors.length > 0) {
    throw new AdminError(500, 'invalid_database', '사용자 데이터베이스 문법이 올바르지 않습니다.');
  }
  const root = document.toJS({ maxAliasCount: 0 });
  if (
    !plainObject(root) ||
    !plainObject(root.users) ||
    Object.keys(root).length !== 1 ||
    !Object.hasOwn(root, 'users')
  ) {
    throw new AdminError(500, 'invalid_database', '사용자 데이터베이스 구조가 올바르지 않습니다.');
  }
  const users = {};
  const emails = new Set();
  for (const [rawUsername, record] of Object.entries(root.users)) {
    const username = normalizeUsername(rawUsername);
    if (username !== rawUsername) {
      throw new AdminError(500, 'invalid_database', '정규화되지 않은 사용자 아이디가 있습니다.');
    }
    users[username] = normalizeRecord(username, record, index);
    if (emails.has(users[username].email)) {
      throw new AdminError(500, 'invalid_database', '중복된 사용자 이메일이 있습니다.');
    }
    emails.add(users[username].email);
  }
  if (Object.keys(users).length === 0) {
    throw new AdminError(500, 'invalid_database', '사용자 데이터베이스가 비어 있습니다.');
  }
  if (!Object.values(users).some((record) => (
    !record.disabled && record.groups.includes(CHIEF_ADMIN_ROLE)
  ))) {
    throw new AdminError(500, 'invalid_database', '활성 최고 관리자가 한 명 이상 필요합니다.');
  }
  return { users };
}

export function serializeUserDatabase(database) {
  const index = refreshApplications();
  const users = {};
  for (const username of Object.keys(database.users).sort()) {
    users[username] = normalizeRecord(username, database.users[username], index);
  }
  const source = `---\n${YAML.stringify({ users }, { indent: 2, lineWidth: 0 })}`;
  parseUserDatabase(source, index);
  return source;
}

// Only directory entries can be identities, even for a valid username that
// coincides with a property inherited from Object.prototype.
export function userRecord(database, username) {
  return Object.hasOwn(database.users, username) ? database.users[username] : undefined;
}

export function publicUser(database, username, index = refreshApplications()) {
  const record = userRecord(database, username);
  if (!record) return undefined;
  const assignment = assignmentFromGroups(record.groups, undefined, index);
  return {
    username,
    displayName: record.displayname,
    email: record.email,
    role: assignment.role,
    applications: assignment.role === CHIEF_ADMIN_ROLE
      ? index.applications.map((application) => application.id)
      : assignment.applications,
    disabled: record.disabled,
  };
}

export function publicUsers(database) {
  const index = refreshApplications();
  return Object.keys(database.users)
    .sort((left, right) => left.localeCompare(right))
    .map((username) => publicUser(database, username, index));
}

export function assertAdminMutationAllowed(database, actor, target, nextRecord) {
  const current = userRecord(database, target);
  if (!current) throw new AdminError(404, 'user_not_found', '사용자를 찾을 수 없습니다.');
  const actorRecord = userRecord(database, actor.username);
  const actorIsChief = actorRecord?.groups.includes(CHIEF_ADMIN_ROLE) ?? false;
  const remainsAdmin = nextRecord.groups.includes(ADMIN_ROLE) && !nextRecord.disabled;
  const wasChief = current.groups.includes(CHIEF_ADMIN_ROLE);
  const remainsChief = nextRecord.groups.includes(CHIEF_ADMIN_ROLE);
  if (
    actor.username === target
    && (
      current.disabled !== nextRecord.disabled
      || current.groups.length !== nextRecord.groups.length
      || current.groups.some((group, index) => group !== nextRecord.groups[index])
    )
  ) {
    throw new AdminError(403, 'self_assignment_forbidden', '자신의 역할, 앱 권한 또는 활성 상태는 변경할 수 없습니다.');
  }
  if (
    !actorIsChief
    && (
      current.groups.includes(ADMIN_ROLE)
      || nextRecord.groups.includes(ADMIN_ROLE)
    )
  ) {
    throw new AdminError(403, 'chief_admin_required', '관리자 계정 변경은 최고 관리자만 할 수 있습니다.');
  }
  if (!actorIsChief && (wasChief || remainsChief)) {
    throw new AdminError(403, 'chief_admin_required', '최고 관리자 변경은 다른 최고 관리자만 할 수 있습니다.');
  }
  if (actor.username === target && !remainsAdmin) {
    throw new AdminError(409, 'self_lockout', '현재 로그인한 관리자 권한은 제거할 수 없습니다.');
  }
  if (wasChief && (!remainsChief || nextRecord.disabled)) {
    const otherEnabledChiefAdmins = Object.entries(database.users).filter(
      ([username, record]) =>
        username !== target && !record.disabled && record.groups.includes(CHIEF_ADMIN_ROLE),
    );
    if (otherEnabledChiefAdmins.length === 0) {
      throw new AdminError(409, 'last_chief_admin', '마지막 활성 최고 관리자는 비활성화하거나 강등할 수 없습니다.');
    }
  }
}

export function assertAdminMayCreate(database, actor, role) {
  const actorRecord = userRecord(database, actor.username);
  if (
    role !== 'user'
    && !actorRecord?.groups.includes(CHIEF_ADMIN_ROLE)
  ) {
    throw new AdminError(403, 'chief_admin_required', '관리자 계정 발급은 최고 관리자만 할 수 있습니다.');
  }
}

export function assertAdminMayResetPassword(database, actor, target) {
  const actorRecord = userRecord(database, actor.username);
  if (actorRecord?.disabled || !actorRecord?.groups.includes(ADMIN_ROLE)) {
    throw new AdminError(403, 'admin_required', '사용자 관리 권한이 없습니다.');
  }
  if (actor.username === target) {
    throw new AdminError(403, 'self_password_reset_forbidden', '본인 비밀번호는 내 정보 화면에서 현재 비밀번호를 확인한 뒤 변경하세요.');
  }
  const account = userRecord(database, target);
  if (!account) throw new AdminError(404, 'user_not_found', '사용자를 찾을 수 없습니다.');
  if (account.groups.includes(ADMIN_ROLE) && !actorRecord.groups.includes(CHIEF_ADMIN_ROLE)) {
    throw new AdminError(403, 'chief_admin_required', '관리자의 임시 비밀번호는 다른 최고 관리자만 재발급할 수 있습니다.');
  }
}

export function assertAuthorizedUser(
  database,
  actor,
  {
    status = 403,
    code = 'user_required',
    message = '내 정보에 접근할 수 없습니다.',
  } = {},
) {
  const record = userRecord(database, actor.username);
  const actorGroups = normalizeGroups(actor.groups, {
    status,
    code,
    message,
  });
  if (
    !record ||
    record.disabled ||
    record.email !== actor.email ||
    record.displayname !== actor.displayName ||
    record.groups.length !== actorGroups.length ||
    record.groups.some((group, index) => group !== actorGroups[index])
  ) {
    throw new AdminError(status, code, message);
  }
}

export function assertAuthorizedAdmin(database, actor) {
  const authorization = {
    status: 403,
    code: 'admin_required',
    message: '사용자 관리 권한이 없습니다.',
  };
  assertAuthorizedUser(database, actor, authorization);
  if (!database.users[actor.username].groups.includes(ADMIN_ROLE)) {
    throw new AdminError(authorization.status, authorization.code, authorization.message);
  }
}

function hashSource(source) {
  return createHash('sha256').update(source).digest('hex');
}

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export class UserStore {
  #lastRead;

  constructor(
    path,
    { backupLimit = 50, lockWaitMs = 3000, staleLockMs = 300000, minimumWriteIntervalMs = 1100 } = {},
  ) {
    this.path = path;
    this.directory = dirname(path);
    this.stateDirectory = basename(this.directory) === 'current' ? dirname(this.directory) : this.directory;
    this.backupDirectory = join(this.stateDirectory, 'backups');
    this.auditPath = join(this.stateDirectory, 'audit.jsonl');
    this.lockPath = join(this.stateDirectory, '.admin.lock');
    this.backupLimit = backupLimit;
    this.lockWaitMs = lockWaitMs;
    this.staleLockMs = staleLockMs;
    this.minimumWriteIntervalMs = minimumWriteIntervalMs;
    this.lastWriteAt = 0;
  }

  async readSource() {
    const directoryMetadata = await lstat(this.directory);
    const stateDirectoryMetadata = await lstat(this.stateDirectory);
    const fileMetadata = await lstat(this.path);
    if (
      !directoryMetadata.isDirectory() ||
      directoryMetadata.isSymbolicLink() ||
      !stateDirectoryMetadata.isDirectory() ||
      stateDirectoryMetadata.isSymbolicLink() ||
      (directoryMetadata.mode & 0o077) !== 0 ||
      (stateDirectoryMetadata.mode & 0o077) !== 0
    ) {
      throw new AdminError(500, 'unsafe_database', '사용자 데이터 디렉터리가 안전하지 않습니다.');
    }
    if (
      !fileMetadata.isFile() ||
      fileMetadata.isSymbolicLink() ||
      fileMetadata.size > 1024 * 1024 ||
      (fileMetadata.mode & 0o077) !== 0
    ) {
      throw new AdminError(500, 'unsafe_database', '사용자 데이터 파일이 안전하지 않습니다.');
    }
    return readFile(this.path, 'utf8');
  }

  async read() {
    return (await this.readVersioned()).database;
  }

  async readVersioned() {
    const source = await this.readSource();
    const revision = hashSource(source);
    const index = refreshApplications();
    // Recheck file safety, contents and the grant catalog on every read. Only
    // parsing is shared. Callers receive independent mutable records as before.
    if (this.#lastRead?.revision !== revision || this.#lastRead.catalogRevision !== index.revision) {
      this.#lastRead = {
        revision,
        catalogRevision: index.revision,
        database: parseUserDatabase(source, index),
      };
    }
    return { revision, database: structuredClone(this.#lastRead.database) };
  }

  async acquireLock() {
    const deadline = Date.now() + this.lockWaitMs;
    while (true) {
      try {
        const handle = await open(this.lockPath, 'wx', 0o600);
        const token = randomBytes(24).toString('hex');
        await handle.writeFile(`${token} ${process.pid} ${new Date().toISOString()}\n`);
        await handle.sync();
        return { handle, token };
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error;
        try {
          const metadata = await stat(this.lockPath);
          if (Date.now() - metadata.mtimeMs > this.staleLockMs) {
            await unlink(this.lockPath);
            continue;
          }
        } catch (metadataError) {
          if (metadataError?.code === 'ENOENT') continue;
          throw metadataError;
        }
        if (Date.now() >= deadline) {
          throw new AdminError(409, 'database_busy', '다른 사용자 관리 작업이 진행 중입니다.');
        }
        await delay(75);
      }
    }
  }

  async releaseLock(lock) {
    await lock.handle.close().catch(() => undefined);
    try {
      const current = await readFile(this.lockPath, 'utf8');
      if (current.startsWith(`${lock.token} `)) await unlink(this.lockPath);
    } catch (error) {
      if (error?.code !== 'ENOENT') console.error('SSO admin lock-release warning');
    }
  }

  async pruneBackups() {
    const entries = (await readdir(this.backupDirectory))
      .filter((name) => name.endsWith('.yml'))
      .sort()
      .reverse();
    await Promise.all(entries.slice(this.backupLimit).map((name) => unlink(join(this.backupDirectory, name))));
  }

  async appendAudit(event) {
    const audit = await open(this.auditPath, 'a', 0o600);
    try {
      await audit.writeFile(`${JSON.stringify(event)}\n`, 'utf8');
      await audit.sync();
    } finally {
      await audit.close();
    }
    await chmod(this.auditPath, 0o600);
  }

  async mutate({ actor, action, target, expectedRevision, transform }) {
    const lock = await this.acquireLock();
    let temporaryPath;
    try {
      const remainingCooldown = this.lastWriteAt + this.minimumWriteIntervalMs - Date.now();
      if (remainingCooldown > 0) await delay(remainingCooldown);
      const beforeSource = await this.readSource();
      const beforeHash = hashSource(beforeSource);
      if (expectedRevision !== undefined && expectedRevision !== beforeHash) {
        throw new AdminError(409, 'stale_revision', '사용자 목록이 변경되었습니다. 새로고침 후 다시 시도하세요.');
      }
      const database = parseUserDatabase(beforeSource);
      const result = await transform(database);
      const candidate = serializeUserDatabase(database);
      if (Buffer.byteLength(candidate, 'utf8') > 1024 * 1024) {
        throw new AdminError(413, 'database_too_large', '사용자 데이터베이스가 너무 큽니다.');
      }

      const revision = hashSource(candidate);
      const currentSource = await this.readSource();
      if (!timingSafeEqual(Buffer.from(beforeHash), Buffer.from(hashSource(currentSource)))) {
        throw new AdminError(409, 'database_changed', '사용자 정보가 동시에 변경되었습니다. 다시 시도하세요.');
      }

      try {
        const auditMetadata = await lstat(this.auditPath);
        if (
          !auditMetadata.isFile() ||
          auditMetadata.isSymbolicLink() ||
          auditMetadata.size > 16 * 1024 * 1024 ||
          (auditMetadata.mode & 0o077) !== 0
        ) {
          throw new AdminError(500, 'unsafe_audit', '사용자 감사 로그가 안전하지 않습니다.');
        }
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }

      await mkdir(this.backupDirectory, { recursive: true, mode: 0o700 });
      const backupDirectoryMetadata = await lstat(this.backupDirectory);
      if (
        !backupDirectoryMetadata.isDirectory() ||
        backupDirectoryMetadata.isSymbolicLink() ||
        (backupDirectoryMetadata.mode & 0o077) !== 0
      ) {
        throw new AdminError(500, 'unsafe_backup', '사용자 백업 디렉터리가 안전하지 않습니다.');
      }
      await chmod(this.backupDirectory, 0o700);
      const stamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 17);
      const backupPath = join(this.backupDirectory, `${stamp}-${beforeHash.slice(0, 12)}.yml`);
      await copyFile(this.path, backupPath, fileConstants.COPYFILE_EXCL);
      await chmod(backupPath, 0o600);
      const backup = await open(backupPath, 'r');
      try {
        await backup.sync();
      } finally {
        await backup.close();
      }

      temporaryPath = join(this.directory, `.users_database.${process.pid}.${randomBytes(8).toString('hex')}.tmp`);
      const temporary = await open(temporaryPath, 'wx', 0o600);
      try {
        await temporary.writeFile(candidate, 'utf8');
        await temporary.sync();
      } finally {
        await temporary.close();
      }
      const auditBase = { id: randomBytes(16).toString('hex'), at: new Date().toISOString(), actor, action, target };
      await this.appendAudit({ ...auditBase, phase: 'prepared' });

      await rename(temporaryPath, this.path);
      temporaryPath = undefined;
      this.lastWriteAt = Date.now();
      try {
        const directory = await open(this.directory, 'r');
        try {
          await directory.sync();
        } finally {
          await directory.close();
        }
        await this.appendAudit({ ...auditBase, at: new Date().toISOString(), phase: 'committed' });
      } catch {
        // The atomic rename is the commit point. Never report failure after a
        // credential has changed and thereby lose its one-time plaintext.
        console.error('SSO admin post-commit durability warning');
      }
      await this.pruneBackups().catch(() => console.error('SSO admin backup-prune warning'));
      return { result, revision };
    } finally {
      if (temporaryPath) await unlink(temporaryPath).catch(() => undefined);
      await this.releaseLock(lock);
    }
  }
}

export function generateTemporaryCredential(
  binary = process.env.SSO_AUTHELIA_BINARY ?? '/usr/local/bin/authelia',
) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      binary,
      [
        'crypto',
        'hash',
        'generate',
        'argon2',
        '--random',
        '--random.length',
        '24',
        '--random.charset',
        'rfc3986',
        '--variant',
        'argon2id',
        '--iterations',
        '3',
        '--memory',
        '65536',
        '--parallelism',
        '4',
        '--key-size',
        '32',
        '--salt-size',
        '16',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout = (stdout + chunk).slice(-8192);
    });
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-8192);
    });
    child.on('error', () => reject(new AdminError(500, 'hash_failed', '임시 비밀번호를 만들 수 없습니다.')));
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new AdminError(500, 'hash_failed', '임시 비밀번호를 만들 수 없습니다.'));
        return;
      }
      const password = stdout.match(/^Random Password:\s*(\S+)\s*$/m)?.[1];
      const digest = stdout.match(/^Digest:\s*(\S+)\s*$/m)?.[1];
      if (!password || !digest || !ARGON2ID.test(digest) || stderr.trim()) {
        reject(new AdminError(500, 'hash_failed', '임시 비밀번호 결과를 검증할 수 없습니다.'));
        return;
      }
      resolve({ password, digest });
    });
  });
}

function passwordProcessingError() {
  return new AdminError(500, 'hash_failed', '비밀번호를 안전하게 처리할 수 없습니다.');
}

function passwordCommandLines(output) {
  return output
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function runPasswordPrompt(
  command,
  password,
  {
    binary = process.env.SSO_AUTHELIA_BINARY ?? '/usr/local/bin/authelia',
    digest,
    scriptBinary = process.env.SCRIPT_BINARY ?? '/usr/bin/script',
    timeoutMs = 15000,
  } = {},
) {
  return new Promise((resolve, reject) => {
    let child;
    let output = '';
    let errorOutput = '';
    let outputBytes = 0;
    let errorOutputBytes = 0;
    let prompted = false;
    let settled = false;
    let timer;

    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) reject(error);
      else resolve(result);
    };
    const terminate = () => {
      if (!child?.pid) return;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    };

    try {
      child = spawn(
        scriptBinary,
        ['-q', '-e', '-E', 'never', '-c', command, '/dev/null'],
        {
          detached: true,
          env: {
            SSO_AUTHELIA_BINARY: binary,
            SSO_PASSWORD_DIGEST: digest ?? '',
            LC_ALL: 'C',
            PATH: '/usr/bin:/bin',
            SHELL: '/bin/sh',
          },
          stdio: ['pipe', 'pipe', 'pipe'],
        },
      );
    } catch {
      reject(passwordProcessingError());
      return;
    }

    timer = setTimeout(() => {
      terminate();
      finish(passwordProcessingError());
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      outputBytes += Buffer.byteLength(chunk, 'utf8');
      if (outputBytes > 16384) {
        terminate();
        finish(passwordProcessingError());
        return;
      }
      output += chunk;
      const promptView = output.replace(/[\r\n]/g, '');
      if (!prompted && new RegExp(`^${PASSWORD_PROMPT} *$`).test(promptView)) {
        prompted = true;
        child.stdin.end(`${password}\n`);
      } else if (prompted && promptView.split(PASSWORD_PROMPT).length !== 2) {
        terminate();
        finish(passwordProcessingError());
      }
    });
    child.stderr.on('data', (chunk) => {
      errorOutputBytes += Buffer.byteLength(chunk, 'utf8');
      if (errorOutputBytes > 4096) {
        terminate();
        finish(passwordProcessingError());
        return;
      }
      errorOutput += chunk;
    });
    child.stdin.on('error', () => undefined);
    child.on('error', () => finish(passwordProcessingError()));
    child.on('close', (code) => {
      if (!prompted || errorOutput.trim()) {
        finish(passwordProcessingError());
        return;
      }
      finish(undefined, { code, output });
    });
  });
}

export async function hashPassword(
  value,
  options = {},
) {
  const password = normalizePassword(value);
  const result = await runPasswordPrompt(HASH_PASSWORD_COMMAND, password, options);
  const lines = passwordCommandLines(result.output);
  const digest = lines[1]?.match(/^Digest: (\S+)$/)?.[1];
  if (
    result.code !== 0 ||
    lines.length !== 2 ||
    lines[0] !== PASSWORD_PROMPT ||
    !digest ||
    !ARGON2ID.test(digest)
  ) {
    throw passwordProcessingError();
  }
  return digest;
}

export async function verifyPassword(
  value,
  digest,
  options = {},
) {
  const password = normalizePassword(value, '현재 비밀번호', 1);
  if (typeof digest !== 'string' || !ARGON2ID.test(digest)) throw passwordProcessingError();
  const result = await runPasswordPrompt(VERIFY_PASSWORD_COMMAND, password, { ...options, digest });
  const lines = passwordCommandLines(result.output);
  if (result.code !== 0 || lines.length !== 2 || lines[0] !== PASSWORD_PROMPT) {
    throw passwordProcessingError();
  }
  if (lines[1] === 'The password does not match the digest.') return false;
  if (lines[1] === 'The password matches the digest.') return true;
  throw passwordProcessingError();
}
