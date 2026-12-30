import {
  accountRequest,
  distinguishApplications,
  hasText,
  loginHref,
  roleLabel,
  validCatalog,
  validProfile,
} from './ui-model.js';

const state = { username: '', revision: '' };
const profileRoot = document.querySelector('#user-profile');
const roleBadge = document.querySelector('#role-badge');
const roleDescription = document.querySelector('#role-description');
const serviceList = document.querySelector('#service-list');
const adminLink = document.querySelector('#admin-link');
const sessionNotice = document.querySelector('#session-notice');
const sessionStatus = document.querySelector('#session-status');
const sessionLogin = document.querySelector('#session-login');
const retrySession = document.querySelector('#retry-session');
const passwordPanel = document.querySelector('#password-panel');
const passwordForm = document.querySelector('#password-form');
const passwordFields = document.querySelector('#password-fields');
const passwordSubmit = document.querySelector('#password-submit');
const passwordStatus = document.querySelector('#password-status');
const passwordLogin = document.querySelector('#password-login');
const retryPasswordSession = document.querySelector('#retry-password-session');
const message = document.querySelector('#message');
const currentField = document.querySelector('#current-password');
const newField = document.querySelector('#new-password');
const confirmField = document.querySelector('#confirm-password');
const lengthHint = document.querySelector('#password-length');

const ROLE_DESCRIPTIONS = {
  user: '내게 허용된 서비스만 이용할 수 있는 계정입니다.',
  admin: '일반 사용자 계정과 서비스 접근 권한을 관리하고 일반 사용자의 임시 비밀번호를 재발급할 수 있습니다.',
  'chief-admin': '모든 서비스와 관리자 계정을 관리할 수 있는 계정입니다.',
};

function loadSession() {
  return accountRequest('/sso/user/api/session', (data) => (
    validProfile(data.profile) && hasText(data.csrfToken) && hasText(data.revision)
    && typeof data.canManageUsers === 'boolean' && validCatalog(data.applications)
    && data.applications.every(({ href }) => typeof href === 'string' && /^\/[a-z][a-z0-9-]{0,47}\/$/.test(href))
    && data.profile.applications.every((id) => data.applications.some((app) => app.id === id))
  ));
}

function renderServices(profile, applications) {
  const permittedIds = new Set(profile.applications);
  serviceList.replaceChildren();
  for (const application of distinguishApplications(applications)) {
    if (!permittedIds.has(application.id)) continue;
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = application.href;
    const name = document.createElement('span');
    name.textContent = application.label;
    link.append(name);
    item.append(link);
    serviceList.append(item);
  }
  if (!serviceList.childElementCount) {
    const empty = document.createElement('li');
    empty.className = 'service-placeholder';
    empty.textContent = '현재 이용하도록 지정된 서비스가 없습니다.';
    serviceList.append(empty);
  }
}

function renderProfile(payload) {
  const { profile } = payload;
  state.username = profile.username;
  state.revision = payload.revision;
  document.querySelector('#profile-name').textContent = profile.displayName;
  document.querySelector('#profile-username').textContent = profile.username;
  document.querySelector('#profile-email').textContent = profile.email;
  roleBadge.textContent = roleLabel(profile.role);
  roleDescription.textContent = ROLE_DESCRIPTIONS[profile.role];
  renderServices(profile, payload.applications);
  adminLink.hidden = payload.canManageUsers !== true;
}

async function boot() {
  retrySession.hidden = true;
  sessionLogin.hidden = true;
  sessionNotice.hidden = false;
  sessionNotice.dataset.tone = 'pending';
  sessionStatus.textContent = '계정 정보를 확인하고 있습니다.';
  profileRoot.setAttribute('aria-busy', 'true');
  try {
    renderProfile(await loadSession());
    sessionNotice.hidden = true;
    passwordPanel.hidden = false;
    passwordFields.disabled = false;
  } catch (error) {
    for (const field of profileRoot.querySelectorAll('dd')) field.textContent = '확인하지 못했습니다.';
    roleBadge.textContent = '확인 실패';
    roleDescription.textContent = '계정 권한을 확인하지 못했습니다.';
    const item = document.createElement('li');
    item.className = 'service-placeholder';
    item.textContent = '서비스 목록을 불러오지 못했습니다.';
    serviceList.replaceChildren(item);
    sessionNotice.dataset.tone = 'error';
    sessionStatus.textContent = error.message;
    retrySession.hidden = false;
    sessionLogin.hidden = !error.login;
    sessionStatus.focus();
  } finally {
    profileRoot.hidden = false;
    profileRoot.setAttribute('aria-busy', 'false');
  }
}

function showMessage(text, { login = false, retry = false } = {}) {
  passwordStatus.textContent = text;
  passwordLogin.hidden = !login;
  retryPasswordSession.hidden = !retry;
  message.dataset.tone = 'error';
  message.hidden = false;
  passwordStatus.focus();
  message.scrollIntoView({ block: 'nearest' });
}

function countPassword() {
  const length = Array.from(newField.value).length;
  lengthHint.textContent = length > 128
    ? `${length}자 입력 · ${length - 128}자 초과`
    : `${length}자 입력 · ${128 - length}자 남음`;
  lengthHint.dataset.over = String(length > 128);
}

function resetPassword() {
  passwordForm.reset();
  countPassword();
}

function setError(input, text = '') {
  const error = document.querySelector(`#${input.id.replace('-password', '-error')}`);
  error.textContent = text;
  error.hidden = !text;
  if (!text) {
    input.removeAttribute('aria-invalid');
    return;
  }
  input.setAttribute('aria-invalid', 'true');
  input.focus();
  error.scrollIntoView({ block: 'nearest' });
}

function validatePassword() {
  const current = currentField.value;
  const next = newField.value;
  const length = Array.from(next).length;
  if (!current) return setError(currentField, '현재 비밀번호를 입력하세요.');
  if (Array.from(current).length > 128 || /[\u0000-\u001f\u007f]/.test(current)) {
    return setError(currentField, '현재 비밀번호는 제어 문자 없이 128자 이하여야 합니다.');
  }
  if (current === next) return setError(newField, '현재 비밀번호와 다른 새 비밀번호를 입력하세요.');
  if (length < 14 || length > 128 || /[\u0000-\u001f\u007f]/.test(next)
    || !/[a-z]/.test(next) || !/[0-9]/.test(next) || !/[\p{P}\p{S}]/u.test(next)) {
    return setError(newField, '14~128자에 영문 소문자, 숫자, 특수문자를 포함하세요. 제어 문자는 사용할 수 없습니다.');
  }
  if (next !== confirmField.value) return setError(confirmField, '새 비밀번호와 확인 입력이 일치하지 않습니다.');
  return true;
}

function setPending(pending, label = '비밀번호 변경') {
  passwordFields.disabled = pending;
  passwordForm.setAttribute('aria-busy', String(pending));
  passwordSubmit.textContent = label;
}

// Never submit a password if another account took over this browser session.
async function confirmSession() {
  const session = await loadSession();
  if (session.profile.username !== state.username) {
    throw Object.assign(new Error('로그인 계정이 바뀌었습니다. 본인 계정으로 다시 로그인해 주세요.'), { login: true });
  }
  return session;
}

function handleSessionFailure(error) {
  if (error.login) resetPassword();
  passwordFields.disabled = true;
  showMessage(error.message, { login: error.login, retry: !error.login });
}

async function refreshPasswordSession() {
  retryPasswordSession.hidden = true;
  setPending(true, '계정 확인 중…');
  try {
    renderProfile(await confirmSession());
    setPending(false);
    showMessage('계정 정보를 갱신했습니다. 입력한 내용을 확인하고 다시 제출해 주세요.');
  } catch (error) {
    setPending(false);
    handleSessionFailure(error);
  }
}

passwordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (passwordFields.disabled) return;
  message.hidden = true;
  if (!validatePassword()) return;
  setPending(true, '계정 확인 중…');
  let session;
  try {
    session = await confirmSession();
  } catch (error) {
    setPending(false);
    handleSessionFailure(error);
    return;
  }
  if (session.revision !== state.revision) {
    renderProfile(session);
    setPending(false);
    showMessage('계정 정보가 변경되었습니다. 최신 정보를 확인하고 다시 제출해 주세요.');
    return;
  }
  setPending(true, '비밀번호 변경 중…');
  try {
    const payload = await accountRequest('/sso/user/api/account/password', (result) => (
      result.changed === true && hasText(result.revision) && hasText(result.logoutUrl)
      && result.logoutUrl.startsWith('/sso/logout?')
    ), {
      method: 'POST',
      csrfToken: session.csrfToken,
      revision: state.revision,
      body: {
        currentPassword: currentField.value,
        newPassword: newField.value,
        confirmPassword: confirmField.value,
      },
    });
    resetPassword();
    window.location.assign(payload.logoutUrl);
  } catch (error) {
    setPending(false);
    if (error.code === 'stale_revision' || error.code === 'database_changed' || error.code === 'invalid_csrf') {
      await refreshPasswordSession();
    } else if (error.uncertain) {
      resetPassword();
      passwordFields.disabled = true;
      showMessage('변경 결과를 확인하지 못했습니다. 다시 제출하지 말고 새 비밀번호로 로그인을 확인해 주세요.', { login: true });
    } else if (error.login) {
      handleSessionFailure(error);
    } else if (error.code === 'current_password_invalid') {
      setError(currentField, error.message);
    } else if (error.code === 'invalid_password' || error.code === 'password_unchanged') {
      setError(newField, error.message);
    } else {
      showMessage(error.message);
    }
  }
});

for (const input of [currentField, newField, confirmField]) {
  input.addEventListener('input', () => {
    setError(input);
    if (input === newField) {
      countPassword();
      setError(confirmField);
    }
  });
}
retrySession.addEventListener('click', boot);
retryPasswordSession.addEventListener('click', refreshPasswordSession);
window.addEventListener('pagehide', resetPassword);
sessionLogin.href = loginHref('/sso/user/');
passwordLogin.href = loginHref('/sso/user/', true);
countPassword();
document.querySelector('#script-notice').hidden = true;
void boot();
