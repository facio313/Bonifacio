export const PAGE_SIZE = 30;

export const ROLE_LABELS = Object.freeze({
  user: '일반 사용자',
  admin: '관리자',
  'chief-admin': '최고 관리자',
});

export const ROLE_DESCRIPTIONS = Object.freeze({
  user: '선택한 서비스만 이용할 수 있습니다.',
  admin: '일반 사용자 계정과 서비스 권한을 관리하고 일반 사용자의 임시 비밀번호를 재발급합니다.',
  'chief-admin': '모든 서비스와 관리자 계정을 관리합니다.',
});

export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

export function userMetrics(users) {
  return users.reduce(
    (metrics, user) => {
      metrics.total += 1;
      if (user.disabled) metrics.disabled += 1;
      else metrics.active += 1;
      if (user.role === 'admin' || user.role === 'chief-admin') metrics.administrators += 1;
      return metrics;
    },
    { total: 0, active: 0, administrators: 0, disabled: 0 },
  );
}

export function applicationSummary(user, applications, limit = 2) {
  const labels = user.role === 'chief-admin'
    ? ['모든 서비스']
    : user.applications.map((id) => (
      applications.find((application) => application.id === id)?.label ?? id
    ));
  return {
    labels: labels.slice(0, limit),
    overflow: Math.max(0, labels.length - limit),
    total: labels.length,
  };
}

export function filterUsers(
  users,
  { query = '', role = 'all', status = 'all', application = 'all' } = {},
) {
  const normalizedQuery = query.trim().toLocaleLowerCase('ko-KR');
  return users
    .filter((user) => {
      if (role !== 'all' && user.role !== role) return false;
      if (status === 'active' && user.disabled) return false;
      if (status === 'disabled' && !user.disabled) return false;
      if (
        application !== 'all'
        && user.role !== 'chief-admin'
        && !user.applications.includes(application)
      ) return false;
      if (!normalizedQuery) return true;
      return [user.username, user.displayName, user.email]
        .some((value) => value.toLocaleLowerCase('ko-KR').includes(normalizedQuery));
    })
    .sort((left, right) => {
      if (left.disabled !== right.disabled) return Number(left.disabled) - Number(right.disabled);
      return (left.displayName || left.username).localeCompare(
        right.displayName || right.username,
        'ko-KR',
      );
    });
}

export function paginateUsers(users, requestedPage, pageSize = PAGE_SIZE) {
  const pageCount = Math.max(1, Math.ceil(users.length / pageSize));
  const page = Math.min(Math.max(1, Number.isInteger(requestedPage) ? requestedPage : 1), pageCount);
  const start = (page - 1) * pageSize;
  return {
    page,
    pageCount,
    start,
    end: Math.min(start + pageSize, users.length),
    users: users.slice(start, start + pageSize),
  };
}

// Labels are editable and may be repeated, whereas the grant ID is stable.
export function distinguishApplications(applications) {
  const key = (label) => label.normalize().trim().toLocaleLowerCase('ko-KR');
  const counts = new Map();
  for (const { label } of applications) counts.set(key(label), (counts.get(key(label)) ?? 0) + 1);
  return applications.map((application) => counts.get(key(application.label)) > 1
    ? { ...application, label: `${application.label} (${application.id})` }
    : application);
}

export function canReissue(actor, target) {
  if (!hasText(actor?.username) || !hasText(target?.username) || actor.username === target.username) return false;
  if (actor.role === 'chief-admin') return Object.hasOwn(ROLE_LABELS, target.role);
  return actor.role === 'admin' && target.role === 'user';
}

export function accountUpdate(user, { displayName, role, applications, disabled }) {
  const previous = user.role === 'chief-admin' ? [] : user.applications;
  const name = displayName.trim();
  if (role !== user.role || disabled !== user.disabled || applications.length !== previous.length
    || applications.some((id, index) => id !== previous[index])) {
    return { displayName: name, role, applications, disabled };
  }
  return name === user.displayName ? null : { displayName: name };
}

export function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function validProfile(value) {
  return hasText(value?.username) && hasText(value.displayName) && hasText(value.email)
    && typeof value.role === 'string' && Object.hasOwn(ROLE_LABELS, value.role)
    && Array.isArray(value.applications) && value.applications.every(hasText);
}

export function validCatalog(applications) {
  return Array.isArray(applications)
    && applications.every((app) => hasText(app?.id) && hasText(app.label))
    && new Set(applications.map(({ id }) => id)).size === applications.length;
}

export function loginHref(path, logout = false) {
  const redirect = new URL(path, window.location.origin);
  return `/sso/${logout ? 'logout' : ''}?${new URLSearchParams({ rd: redirect.href })}`;
}

export async function accountRequest(url, validate, { method = 'GET', body, csrfToken, revision } = {}) {
  const writing = method !== 'GET';
  const headers = { Accept: 'application/json' };
  if (writing) {
    headers['Content-Type'] = 'application/json';
    headers['X-CSRF-Token'] = csrfToken;
    headers['If-Match'] = revision;
  }
  const signal = AbortSignal.timeout(15000);
  let response;
  let payload;
  try {
    response = await fetch(url, {
      method, headers, signal, cache: 'no-store', credentials: 'same-origin', redirect: 'manual',
      body: writing ? JSON.stringify(body) : undefined,
    });
    if (!response.redirected && response.status !== 401 && response.headers.get('content-type')?.includes('application/json')) {
      payload = await response.json();
    }
  } catch {
    const message = signal.aborted ? '응답 시간이 초과됐습니다.' : '서버 응답을 확인할 수 없습니다.';
    throw Object.assign(new Error(message), { uncertain: writing });
  }
  if (response.type === 'opaqueredirect' || response.redirected
    || (response.status >= 300 && response.status < 400) || response.status === 401) {
    throw Object.assign(new Error('로그인이 만료되었습니다. 다시 로그인해 주세요.'), { login: true });
  }
  if (!response.ok) {
    const denied = response.status === 403;
    const fallback = denied ? '계정의 접근 권한을 확인해 주세요.' : `요청을 처리하지 못했습니다. (${response.status})`;
    throw Object.assign(new Error(hasText(payload?.message) ? payload.message : fallback), {
      code: payload?.error,
      login: denied && payload?.error !== 'invalid_csrf',
      uncertain: writing && response.status >= 500,
    });
  }
  if (!payload || !validate(payload)) {
    const html = response.headers.get('content-type')?.includes('text/html') ?? false;
    const message = html ? '계정 정보 대신 웹페이지가 열렸습니다. 로그인 상태를 확인해 주세요.' : '응답 형식을 확인할 수 없습니다.';
    throw Object.assign(new Error(message), { uncertain: writing, login: html });
  }
  return payload;
}
