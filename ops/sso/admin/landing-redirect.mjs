import {
  CHIEF_ADMIN_ROLE,
  ROLE_CONTRACT,
  groupsForAssignment,
  refreshApplications,
} from './lib.mjs';

// Precompute the complete accepted single-grant assertions. The landing has
// no account volume; the verified catalog API resolves all runtime app URLs.
const destinations = new Map();
const index = refreshApplications();
for (const role of ROLE_CONTRACT.roles) {
  if (role === CHIEF_ADMIN_ROLE) continue;
  for (const { id } of ROLE_CONTRACT.applications) {
    const groups = groupsForAssignment(role, [id], index).join(ROLE_CONTRACT.separator);
    destinations.set(groups, `/${id}/`);
  }
}

export function singleApplicationRedirect(rawGroups) {
  return destinations.get(rawGroups) ?? null;
}

export function landingRedirect(method, pathname, rawGroups) {
  if (method !== 'GET' && method !== 'HEAD') return null;
  if (pathname !== '/' && pathname !== '/index.html') return null;
  return singleApplicationRedirect(rawGroups);
}
