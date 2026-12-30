import {
  PAGE_SIZE,
  ROLE_DESCRIPTIONS,
  accountRequest,
  accountUpdate,
  applicationSummary,
  canReissue,
  distinguishApplications,
  filterUsers,
  hasText,
  loginHref,
  paginateUsers,
  roleLabel,
  userMetrics,
  validCatalog,
  validProfile,
} from './ui-model.js';

const state = {
  ready: false,
  loading: false,
  edit: null,
  createRevision: '',
  actor: null,
  users: [],
  revision: '',
  authorization: { roles: [], applications: [], chiefAdminRole: 'chief-admin' },
  filters: { query: '', role: 'all', status: 'all', application: 'all' },
  page: 1,
  selectedUsername: null,
};

const elements = {
  actor: document.querySelector('#actor'),
  message: document.querySelector('#message'),
  users: document.querySelector('#users'),
  emptyState: document.querySelector('#empty-state'),
  resultCount: document.querySelector('#result-count'),
  pageStatus: document.querySelector('#page-status'),
  previousPage: document.querySelector('#previous-page'),
  nextPage: document.querySelector('#next-page'),
  search: document.querySelector('#search'),
  roleFilter: document.querySelector('#role-filter'),
  statusFilter: document.querySelector('#status-filter'),
  applicationFilter: document.querySelector('#application-filter'),
  refresh: document.querySelector('#refresh'),
  openCreate: document.querySelector('#open-create'),
  createDialog: document.querySelector('#create-dialog'),
  createForm: document.querySelector('#create-form'),
  createSubmit: document.querySelector('#create-submit'),
  createAuthorization: document.querySelector('#create-authorization'),
  userDialog: document.querySelector('#user-dialog'),
  userForm: document.querySelector('#user-form'),
  selectedDisplayName: document.querySelector('#selected-display-name'),
  selectedUsername: document.querySelector('#selected-username'),
  editDisplayName: document.querySelector('#edit-display-name'),
  editEmail: document.querySelector('#edit-email'),
  editAuthorization: document.querySelector('#edit-authorization'),
  editDisabled: document.querySelector('#edit-disabled'),
  editLockNote: document.querySelector('#edit-lock-note'),
  saveUser: document.querySelector('#save-user'),
  resetPassword: document.querySelector('#reset-password'),
  passwordResetDialog: document.querySelector('#password-reset-dialog'),
  passwordResetForm: document.querySelector('#password-reset-form'),
  passwordResetDescription: document.querySelector('#password-reset-description'),
  dangerZone: document.querySelector('.danger-zone'),
  credentialDialog: document.querySelector('#credential-dialog'),
  credentialUsername: document.querySelector('#credential-username'),
  credentialPassword: document.querySelector('#credential-password'),
  credentialConfirm: document.querySelector('#credential-confirm'),
  credentialClose: document.querySelector('#credential-close'),
  credentialResult: document.querySelector('#credential-result'),
  copyPassword: document.querySelector('#copy-password'),
  metrics: {
    total: document.querySelector('#metric-total'),
    active: document.querySelector('#metric-active'),
    administrators: document.querySelector('#metric-administrators'),
    disabled: document.querySelector('#metric-disabled'),
  },
};

let createAssignmentControls;
let editAssignmentControls;
const dialogTriggers = new WeakMap();
let saving = false;

function showMessage(text, tone = 'success', login = false) {
  const status = elements.message.querySelector('p');
  status.textContent = text;
  elements.message.dataset.tone = tone;
  elements.message.querySelector('[data-login]').hidden = !login;
  elements.message.hidden = false;
  if (tone === 'error' && !document.querySelector('dialog[open]')) status.focus();
}

function feedback(form, text = '', { login = false, reload = false, compare = false, inspect = '' } = {}) {
  const notice = form.querySelector('[data-feedback]');
  notice.hidden = !text;
  const status = notice.querySelector('p');
  status.textContent = text;
  notice.querySelector('[data-login]').hidden = !login;
  for (const [selector, visible] of [['[data-reload]', reload], ['[data-use-latest]', compare], ['[data-inspect]', inspect]]) {
    const button = notice.querySelector(selector);
    if (button) button.hidden = !visible;
  }
  if (inspect) notice.querySelector('[data-inspect]').dataset.username = inspect;
  if (text) {
    status.focus();
    notice.scrollIntoView({ block: 'nearest' });
  }
}

function setFieldError(input, text = '') {
  const id = input.getAttribute('aria-describedby').split(' ').at(-1);
  const error = document.getElementById(id);
  error.textContent = text;
  error.hidden = !text;
  if (text) {
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    error.scrollIntoView({ block: 'nearest' });
  } else {
    input.removeAttribute('aria-invalid');
  }
}

function validAdmin(data) {
  return validProfile(data.actor) && ['admin', 'chief-admin'].includes(data.actor.role)
    && data.authorization?.chiefAdminRole === 'chief-admin'
    && Array.isArray(data.authorization.roles)
    && ['user', 'admin', 'chief-admin'].every((role) => data.authorization.roles.includes(role))
    && validCatalog(data.authorization.applications);
}

function validUser(user) {
  return validProfile(user) && typeof user.disabled === 'boolean';
}

function getSession() {
  return accountRequest('/sso/admin/api/session', (data) => validAdmin(data) && hasText(data.csrfToken));
}

function checkActor(actor, expected) {
  if (expected && (actor.username !== expected.username || actor.role !== expected.role)) {
    throw Object.assign(new Error('로그인 계정이나 관리 권한이 바뀌었습니다. 다시 로그인해 주세요.'), { login: true });
  }
}

function isChiefAdmin() {
  return state.actor?.role === state.authorization.chiefAdminRole;
}

function assignmentControls(
  selectedRole = 'user',
  selectedApplications = [],
  { lockRole = false, lockAll = false } = {},
) {
  const wrapper = document.createElement('div');
  wrapper.className = 'authorization-fields';

  const roleLabelElement = document.createElement('label');
  roleLabelElement.className = 'role-select-label';
  roleLabelElement.append(document.createTextNode('역할'));
  const roleSelect = document.createElement('select');
  roleSelect.className = 'role-select';
  const availableRoles = isChiefAdmin()
    ? state.authorization.roles
    : state.authorization.roles.filter((role) => role === 'user' || role === selectedRole);
  for (const role of availableRoles) {
    const option = document.createElement('option');
    option.value = role;
    option.textContent = roleLabel(role);
    option.selected = role === selectedRole;
    roleSelect.append(option);
  }
  roleSelect.disabled = lockRole || lockAll;
  const roleDescription = document.createElement('p');
  roleDescription.className = 'role-description';
  roleLabelElement.append(roleSelect, roleDescription);

  const applicationsFieldset = document.createElement('fieldset');
  applicationsFieldset.className = 'application-fieldset';
  const legend = document.createElement('legend');
  legend.textContent = '서비스 접근';
  const hint = document.createElement('p');
  hint.className = 'field-hint';
  const applicationGrid = document.createElement('div');
  applicationGrid.className = 'application-grid';
  const applicationInputs = new Map();
  const rememberedApplications = new Set(
    selectedRole === state.authorization.chiefAdminRole ? [] : selectedApplications,
  );

  for (const application of state.authorization.applications) {
    const label = document.createElement('label');
    label.className = 'check-row';
    const field = document.createElement('input');
    field.type = 'checkbox';
    field.value = application.id;
    field.checked = selectedApplications.includes(application.id);
    const name = document.createElement('span');
    name.textContent = application.label;
    if (application.label.length > 24) applicationGrid.classList.add('has-long-name');
    label.append(field, name);
    applicationInputs.set(application.id, field);
    field.addEventListener('change', () => {
      if (field.checked) rememberedApplications.add(application.id);
      else rememberedApplications.delete(application.id);
    });
    applicationGrid.append(label);
  }

  const synchronize = () => {
    const role = roleSelect.value;
    const chief = role === state.authorization.chiefAdminRole;
    roleDescription.textContent = ROLE_DESCRIPTIONS[role] ?? '';
    hint.textContent = chief ? '모든 서비스가 자동으로 허용됩니다.' : '허용할 서비스만 선택하세요.';
    for (const field of applicationInputs.values()) {
      field.disabled = chief || lockAll;
      field.checked = chief || rememberedApplications.has(field.value);
    }
  };
  roleSelect.addEventListener('change', synchronize);
  synchronize();

  applicationsFieldset.append(legend, hint, applicationGrid);
  wrapper.append(roleLabelElement, applicationsFieldset);
  return {
    element: wrapper,
    value: () => ({
      role: roleSelect.value,
      applications: roleSelect.value === state.authorization.chiefAdminRole
        ? []
        : state.authorization.applications
          .map((application) => application.id)
          .filter((id) => applicationInputs.get(id).checked),
    }),
  };
}

function openDialog(dialog, trigger) {
  dialogTriggers.set(dialog, trigger ?? document.activeElement);
  dialog.showModal();
  window.requestAnimationFrame(() => {
    const focusTarget = dialog.querySelector('[autofocus]:not(:disabled)')
      ?? dialog.querySelector('input:not(:disabled), select:not(:disabled), button:not(:disabled)');
    focusTarget?.focus();
  });
}

function allowClose(dialog) {
  if (dialog === elements.credentialDialog) {
    credentialMessage('먼저 비밀번호를 안전하게 전달하고 확인 후 닫기를 눌러 주세요.', true);
    return false;
  }
  return !saving;
}

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('cancel', (event) => {
    if (!allowClose(dialog)) event.preventDefault();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog && allowClose(dialog)) dialog.close();
  });
  dialog.addEventListener('close', () => {
    const trigger = dialogTriggers.get(dialog);
    dialogTriggers.delete(dialog);
    if (dialog === elements.userDialog) {
      state.edit = null;
      state.selectedUsername = null;
      for (const row of elements.users.querySelectorAll('.user-row')) row.setAttribute('aria-selected', 'false');
    }
    if (!document.querySelector('dialog[open]') || trigger?.closest('dialog[open]')) {
      (trigger?.isConnected ? trigger : elements.refresh).focus();
    }
  });
}
for (const button of document.querySelectorAll('[data-close-dialog]')) {
  button.addEventListener('click', () => {
    if (!saving) button.closest('dialog').close();
  });
}

function updateMetrics() {
  const metrics = userMetrics(state.users);
  for (const [key, value] of Object.entries(metrics)) elements.metrics[key].textContent = String(value);
}

function userRow(user, tabStop) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'user-row';
  row.dataset.username = user.username;
  row.tabIndex = tabStop ? 0 : -1;
  row.setAttribute('role', 'option');
  row.setAttribute('aria-selected', String(user.username === state.selectedUsername));

  const identity = document.createElement('span');
  identity.className = 'user-identity';
  const name = document.createElement('strong');
  name.textContent = user.displayName || user.username;
  const detail = document.createElement('span');
  detail.textContent = `@${user.username} · ${user.email}`;
  identity.append(name, detail);

  const role = document.createElement('span');
  role.className = 'role-badge';
  role.textContent = roleLabel(user.role);

  const services = document.createElement('span');
  services.className = 'service-summary';
  const summary = applicationSummary(user, state.authorization.applications);
  if (summary.labels.length === 0) {
    const chip = document.createElement('span');
    chip.className = 'service-chip';
    chip.textContent = '권한 없음';
    services.append(chip);
  } else {
    for (const label of summary.labels) {
      const chip = document.createElement('span');
      chip.className = 'service-chip';
      chip.textContent = label;
      services.append(chip);
    }
  }
  if (summary.overflow > 0) {
    const more = document.createElement('span');
    more.className = 'more-chip';
    more.textContent = `+${summary.overflow}`;
    more.setAttribute('aria-label', `추가 서비스 ${summary.overflow}개`);
    services.append(more);
  }

  const status = document.createElement('span');
  status.className = `status-badge ${user.disabled ? 'disabled' : 'active'}`;
  status.textContent = user.disabled ? '비활성' : '활성';
  const action = document.createElement('span');
  action.className = 'row-action';
  action.textContent = '편집';

  row.append(identity, role, services, status, action);
  row.addEventListener('click', () => openUserEditor(user.username, row));
  return row;
}

function renderUsers() {
  const filtered = filterUsers(state.users, state.filters);
  const page = paginateUsers(filtered, state.page, PAGE_SIZE);
  state.page = page.page;
  const selectedVisible = page.users.some((user) => user.username === state.selectedUsername);
  elements.users.replaceChildren(...page.users.map((user, index) => (
    userRow(user, selectedVisible ? user.username === state.selectedUsername : index === 0)
  )));
  elements.emptyState.hidden = filtered.length !== 0;
  const range = filtered.length === 0 ? '0명' : `${page.start + 1}–${page.end}명`;
  elements.resultCount.textContent = `전체 ${state.users.length}명 중 ${filtered.length}명 · ${range} 표시`;
  elements.pageStatus.textContent = `${page.page} / ${page.pageCount}`;
  elements.previousPage.disabled = page.page <= 1;
  elements.nextPage.disabled = page.page >= page.pageCount;
}

function populateApplicationFilter() {
  const options = state.authorization.applications.map((application) => {
    const option = document.createElement('option');
    option.value = application.id;
    option.textContent = application.label;
    return option;
  });
  const filter = elements.applicationFilter;
  filter.replaceChildren(filter.options[0], ...options);
  filter.value = state.filters.application;
  if (!filter.value) state.filters.application = filter.value = 'all';
}

function updateDirectoryControls() {
  const locked = state.loading || !state.ready;
  elements.openCreate.disabled = locked;
  elements.users.inert = locked;
  elements.refresh.disabled = state.loading;
  elements.refresh.textContent = state.loading ? '확인 중…' : '새로고침';
  elements.users.setAttribute('aria-busy', String(state.loading));
  for (const input of document.querySelectorAll('.filter-bar input, .filter-bar select')) input.disabled = locked;
  if (locked) {
    elements.nextPage.disabled = true;
    elements.previousPage.disabled = true;
  }
}

async function loadDirectory() {
  state.loading = true;
  updateDirectoryControls();
  try {
    const session = await getSession();
    checkActor(session.actor, state.actor);
    const data = await accountRequest('/sso/admin/api/users', (value) => (
      validAdmin(value) && hasText(value.revision) && Array.isArray(value.users) && value.users.every(validUser)
    ));
    checkActor(data.actor, session.actor);
    const applications = distinguishApplications(data.authorization.applications);
    const known = new Set(applications.map(({ id }) => id));
    if (data.users.some((user) => user.applications.some((id) => !known.has(id)))) {
      throw new Error('표시할 수 없는 서비스 권한이 있습니다. 목록을 다시 불러와 주세요.');
    }
    const own = data.users.find((user) => user.username === data.actor.username);
    if (own && (own.displayName !== data.actor.displayName || own.role !== data.actor.role || own.disabled)) {
      throw Object.assign(new Error('로그인 정보와 계정 정보가 다릅니다. 다시 로그인해 주세요.'), { login: true });
    }
    state.actor = data.actor;
    state.authorization = { ...data.authorization, applications };
    state.users = data.users;
    state.revision = data.revision;
    state.ready = true;
    elements.actor.textContent = `${state.actor.displayName} · ${roleLabel(state.actor.role)}`;
    populateApplicationFilter();
    updateMetrics();
    renderUsers();
  } catch (error) {
    state.ready = false;
    elements.actor.textContent = error.login ? '로그인 확인 필요' : '계정 확인 실패';
    elements.resultCount.textContent = '목록을 불러오지 못했습니다. 새로고침으로 다시 시도하세요.';
    elements.users.replaceChildren();
    elements.emptyState.hidden = true;
    for (const metric of Object.values(elements.metrics)) metric.textContent = '—';
    throw error;
  } finally {
    state.loading = false;
    updateDirectoryControls();
  }
}

async function refreshDirectory(success = '') {
  if (state.loading) return;
  elements.message.hidden = true;
  try {
    await loadDirectory();
    if (success) showMessage(success);
  } catch (error) {
    const text = success ? `${success} 다만 최신 목록을 불러오지 못했습니다. ${error.message}` : error.message;
    showMessage(text, 'error', error.login);
  }
}

function openUserEditor(username, trigger) {
  if (saving || state.loading || !state.ready) return;
  const user = state.users.find((candidate) => candidate.username === username);
  if (!user) return;
  state.selectedUsername = username;
  fillEditor(user);
  openDialog(elements.userDialog, trigger);
}

function fillEditor(user) {
  state.edit = { user, revision: state.revision };
  feedback(elements.userForm);
  setFieldError(elements.editDisplayName);
  for (const row of elements.users.querySelectorAll('.user-row')) {
    row.setAttribute('aria-selected', String(row.dataset.username === user.username));
    row.tabIndex = row.dataset.username === user.username ? 0 : -1;
  }

  const actorIsSelf = user.username === state.actor.username;
  const fullyLocked = !isChiefAdmin() && user.role !== 'user';
  elements.selectedDisplayName.textContent = user.displayName || user.username;
  elements.selectedUsername.textContent = `@${user.username}`;
  elements.editDisplayName.value = user.displayName;
  elements.editDisplayName.disabled = fullyLocked;
  elements.editEmail.value = user.email;
  elements.editDisabled.checked = user.disabled;
  elements.editDisabled.disabled = actorIsSelf || fullyLocked;
  elements.editAuthorization.replaceChildren();
  editAssignmentControls = assignmentControls(user.role, user.applications, {
    lockRole: actorIsSelf,
    lockAll: actorIsSelf || fullyLocked,
  });
  elements.editAuthorization.append(editAssignmentControls.element);
  elements.saveUser.disabled = fullyLocked;
  const canReset = canReissue(state.actor, user);
  elements.dangerZone.hidden = !canReset;
  elements.resetPassword.disabled = !canReset;
  elements.editLockNote.hidden = !(actorIsSelf || fullyLocked || !isChiefAdmin());
  if (actorIsSelf) {
    elements.editLockNote.textContent = '내 역할·서비스·상태는 여기서 바꿀 수 없습니다. 비밀번호는 내 정보 화면에서 변경하세요.';
  } else if (fullyLocked) {
    elements.editLockNote.textContent = '관리자 계정의 변경과 임시 비밀번호 재발급은 다른 최고 관리자만 할 수 있습니다.';
  } else if (!isChiefAdmin()) {
    elements.editLockNote.textContent = '일반 사용자 계정만 편집하고 임시 비밀번호를 재발급할 수 있습니다.';
  }
}

function resetFilters() {
  state.page = 1;
  state.filters = {
    query: elements.search.value,
    role: elements.roleFilter.value,
    status: elements.statusFilter.value,
    application: elements.applicationFilter.value,
  };
  renderUsers();
}

for (const field of [elements.search, elements.roleFilter, elements.statusFilter, elements.applicationFilter]) {
  field.addEventListener(field === elements.search ? 'input' : 'change', resetFilters);
}

elements.users.addEventListener('keydown', (event) => {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const rows = [...elements.users.querySelectorAll('.user-row')];
  if (rows.length === 0) return;
  const current = Math.max(0, rows.indexOf(document.activeElement));
  const next = event.key === 'Home'
    ? 0
    : event.key === 'End'
      ? rows.length - 1
      : event.key === 'ArrowDown'
        ? Math.min(rows.length - 1, current + 1)
        : Math.max(0, current - 1);
  event.preventDefault();
  for (const row of rows) row.tabIndex = row === rows[next] ? 0 : -1;
  rows[next].focus();
});

elements.previousPage.addEventListener('click', () => {
  state.page -= 1;
  renderUsers();
  elements.users.querySelector('.user-row')?.focus();
});
elements.nextPage.addEventListener('click', () => {
  state.page += 1;
  renderUsers();
  elements.users.querySelector('.user-row')?.focus();
});

elements.refresh.addEventListener('click', () => refreshDirectory());

function fillCreate(assignment = {}) {
  state.createRevision = state.revision;
  createAssignmentControls = assignmentControls(assignment.role, assignment.applications);
  elements.createAuthorization.replaceChildren(createAssignmentControls.element);
  elements.createSubmit.disabled = false;
}

elements.openCreate.addEventListener('click', () => {
  if (saving || !state.ready || state.loading) return;
  elements.createForm.reset();
  for (const input of elements.createForm.querySelectorAll('input[aria-invalid]')) setFieldError(input);
  feedback(elements.createForm);
  fillCreate();
  openDialog(elements.createDialog, elements.openCreate);
});

function editChanges() {
  return accountUpdate(state.edit.user, {
    ...editAssignmentControls.value(),
    displayName: elements.editDisplayName.value,
    disabled: elements.editDisabled.checked,
  });
}

function setSaving(form, text) {
  saving = true;
  form.setAttribute('aria-busy', 'true');
  const enabled = [...form.querySelectorAll('input:enabled, select:enabled, button:enabled')];
  const button = form.querySelector('button[type="submit"]');
  const label = button.textContent;
  button.textContent = text;
  for (const control of enabled) control.disabled = true;
  return () => {
    for (const control of enabled) control.disabled = false;
    button.textContent = label;
    form.setAttribute('aria-busy', 'false');
    saving = false;
  };
}

function recoveryHint() {
  return '임시 비밀번호를 전달하지 못했다면 해당 계정을 열어 재발급해 주세요.'
    + (isChiefAdmin() ? '' : ' 관리자 계정은 다른 최고 관리자에게 요청하세요.');
}

// Never attach a new revision to an existing edit. The operator must first
// compare the new values and explicitly replace the stale form.
async function reviewLatest(form, reason, login = false) {
  const creating = form === elements.createForm;
  const username = creating ? form.elements.username.value : state.edit.user.username;
  const finish = setSaving(form, '최신 정보 확인 중…');
  try {
    await loadDirectory();
  } catch (error) {
    feedback(form, `${reason} 최신 정보를 확인하지 못했습니다. ${error.message}`, { reload: true, login: login || error.login });
    return;
  } finally {
    finish();
    if (creating) elements.createSubmit.disabled = true;
    else {
      elements.saveUser.disabled = true;
      elements.resetPassword.disabled = true;
    }
  }
  const latest = state.users.find((item) => item.username === username);
  if (creating) {
    fillCreate(createAssignmentControls.value());
    if (latest) {
      feedback(form, `${reason} @${username} 계정이 목록에 있습니다. ${recoveryHint()}`, { inspect: username, login });
    } else {
      feedback(form, `${reason} 최신 목록에서 같은 아이디를 찾지 못했습니다. 입력 내용을 확인하고 직접 다시 제출해 주세요.`, { login });
    }
    return;
  }
  if (!latest) {
    feedback(form, `${reason} 최신 목록에서 이 계정을 찾지 못했습니다. 창을 닫고 목록을 확인하세요.`, { login });
    return;
  }
  const services = applicationSummary(latest, state.authorization.applications, Infinity).labels.join(', ') || '없음';
  feedback(form, `${reason}\n최신 정보 · ${latest.displayName} · ${roleLabel(latest.role)} · ${latest.disabled ? '비활성' : '활성'}\n서비스 · ${services}\n현재 입력과 비교한 뒤 다시 편집해 주세요.`, { compare: true, login });
}

for (const button of document.querySelectorAll('[data-reload]')) {
  button.addEventListener('click', () => reviewLatest(button.form, '최신 목록을 확인해 주세요.'));
}
document.querySelector('[data-use-latest]').addEventListener('click', () => {
  const latest = state.users.find((user) => user.username === state.edit.user.username);
  if (!latest || !state.ready) return;
  fillEditor(latest);
  (elements.editDisplayName.disabled ? elements.userDialog.querySelector('button') : elements.editDisplayName).focus();
});
document.querySelector('[data-inspect]').addEventListener('click', (event) => {
  elements.createDialog.close();
  openUserEditor(event.currentTarget.dataset.username, elements.openCreate);
});

async function handleSaveError(form, error) {
  const reset = form === elements.passwordResetForm;
  if (error.code === 'stale_revision' || error.code === 'database_changed' || error.uncertain) {
    if (reset) elements.passwordResetDialog.close();
    const reason = error.uncertain
      ? '저장 결과를 확인하지 못했습니다. 요청을 다시 보내기 전에 목록을 확인하세요.'
      : '다른 변경이 있어 저장하지 않았습니다.';
    await reviewLatest(reset ? elements.userForm : form, reset && error.uncertain ? `${reason} ${recoveryHint()}` : reason, error.login);
    return;
  }
  if (error.code === 'invalid_csrf') {
    feedback(form, '요청 확인 시간이 지났습니다. 다시 제출하면 로그인 정보를 확인한 뒤 한 번만 처리합니다.');
    return;
  }
  if (form === elements.createForm) {
    if (['username_exists', 'invalid_username'].includes(error.code)) return setFieldError(form.elements.username, error.message);
    if (['email_exists', 'invalid_email'].includes(error.code)) return setFieldError(form.elements.email, error.message);
  }
  feedback(form, error.message, { login: error.login });
}

async function saveAccount(form, username, revision, body) {
  const creating = form === elements.createForm;
  const reset = form === elements.passwordResetForm;
  const issuing = creating || reset;
  const path = creating ? '' : `/${encodeURIComponent(username)}${reset ? '/reset-password' : ''}`;
  const finish = setSaving(form, '계정 확인 중…');
  feedback(form);
  let result;
  try {
    const session = await getSession();
    checkActor(session.actor, state.actor);
    form.querySelector('button[type="submit"]').textContent = issuing ? '발급 중…' : '저장 중…';
    result = await accountRequest(`/sso/admin/api/users${path}`, (data) => (
      hasText(data.revision) && validUser(data.user) && data.user.username === username
      && (!issuing || hasText(data.temporaryPassword))
    ), {
      method: issuing ? 'POST' : 'PATCH', body, revision, csrfToken: session.csrfToken,
    });
  } catch (error) {
    finish();
    await handleSaveError(form, error);
    return;
  }
  finish();
  form.closest('dialog').close();
  if (reset) elements.userDialog.close();
  if (issuing) {
    showCredential(username, result.temporaryPassword);
    result = null;
  }
  const action = creating ? '계정을 발급했습니다.' : reset ? '임시 비밀번호를 재발급했습니다.' : '계정을 변경했습니다.';
  await refreshDirectory(`${username} ${action}`);
  if (!issuing && !document.querySelector('dialog[open]') && state.ready) {
    const row = [...elements.users.querySelectorAll('.user-row')].find((item) => item.dataset.username === username);
    (row ?? elements.refresh).focus();
  }
}

const { username: usernameField, displayName: displayNameField, email: emailField } = elements.createForm.elements;
usernameField.addEventListener('input', () => {
  const value = usernameField.value.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  if (value === usernameField.value) return;
  const { selectionStart, selectionEnd } = usernameField;
  usernameField.value = value;
  usernameField.setSelectionRange(selectionStart, selectionEnd);
});
for (const input of [usernameField, displayNameField, emailField, elements.editDisplayName]) {
  input.addEventListener('input', () => setFieldError(input));
}

elements.createForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (saving || elements.createSubmit.disabled || !state.ready) return;
  if (!usernameField.validity.valid) {
    setFieldError(usernameField, '영문 소문자 또는 숫자로 시작하고 영문 소문자, 숫자, _, -만 사용해 주세요.');
    return;
  }
  if (!displayNameField.value.trim()) return setFieldError(displayNameField, '표시 이름을 입력하세요.');
  if (!emailField.validity.valid) return setFieldError(emailField, '도메인에 점이 있는 이메일 주소를 입력하세요.');
  const username = usernameField.value;
  void saveAccount(elements.createForm, username, state.createRevision, {
    username,
    displayName: displayNameField.value.trim(),
    email: emailField.value,
    ...createAssignmentControls.value(),
  });
});

elements.userForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (saving || elements.saveUser.disabled || !state.edit || !state.ready) return;
  if (!elements.editDisplayName.value.trim()) return setFieldError(elements.editDisplayName, '표시 이름을 입력하세요.');
  const changes = editChanges();
  if (!changes) return feedback(elements.userForm, '변경한 항목이 없습니다.');
  void saveAccount(elements.userForm, state.edit.user.username, state.edit.revision, changes);
});

elements.resetPassword.addEventListener('click', () => {
  if (saving || !state.edit || elements.resetPassword.disabled) return;
  if (editChanges()) {
    feedback(elements.userForm, '저장하지 않은 변경이 있습니다. 변경을 저장하거나 취소한 뒤 비밀번호를 재발급해 주세요.');
    return;
  }
  feedback(elements.userForm);
  feedback(elements.passwordResetForm);
  const { user } = state.edit;
  elements.passwordResetDescription.textContent = `${user.displayName} (@${user.username}) 계정에 새 임시 비밀번호를 발급할까요?`;
  openDialog(elements.passwordResetDialog, elements.resetPassword);
});

elements.passwordResetForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (saving || !state.edit || !canReissue(state.actor, state.edit.user) || elements.resetPassword.disabled || !state.ready) return;
  void saveAccount(elements.passwordResetForm, state.edit.user.username, state.edit.revision, {});
});

function credentialMessage(text, error = false) {
  elements.credentialResult.textContent = text;
  elements.credentialResult.hidden = false;
  elements.credentialResult.dataset.tone = error ? 'error' : 'success';
  elements.credentialResult.scrollIntoView({ block: 'nearest' });
}

function showCredential(username, password) {
  elements.credentialUsername.textContent = username;
  elements.credentialPassword.textContent = password;
  elements.credentialConfirm.checked = false;
  elements.credentialClose.disabled = true;
  elements.credentialResult.hidden = true;
  document.querySelector('#credential-help').textContent = recoveryHint();
  openDialog(elements.credentialDialog, elements.openCreate);
}

elements.copyPassword.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(elements.credentialPassword.textContent);
    credentialMessage('임시 비밀번호를 클립보드에 복사했습니다.');
  } catch {
    credentialMessage('복사하지 못했습니다. 표시된 임시 비밀번호를 선택해 직접 복사하세요.', true);
  }
});

elements.credentialConfirm.addEventListener('change', () => {
  elements.credentialClose.disabled = !elements.credentialConfirm.checked;
});
function clearCredential() {
  elements.credentialUsername.textContent = '';
  elements.credentialPassword.textContent = '';
}
elements.credentialDialog.addEventListener('close', clearCredential);
window.addEventListener('pagehide', clearCredential);
for (const link of document.querySelectorAll('[data-login]')) link.href = loginHref('/sso/admin/', true);
document.querySelector('#script-notice').hidden = true;
document.querySelector('.admin-shell').hidden = false;
void refreshDirectory();
