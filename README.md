# Bonifacio

Portfolio landing page and the deployment contract for the shared `bonifacio.work` SSO edge.

## Public portfolio

Visitors can open [the portfolio](https://bonifacio.work/) or `/index.html` without signing in. The page shows selected project summaries, public blog posts and contact links. **로그인** opens central sign-in and returns to the site root. Opening a project still requires the corresponding access grant. The public view never requests a personal catalog or editor access.

## Single sign-on

The production login portal is served at `https://bonifacio.work/sso/`. Authelia keeps the shared browser session. Host Nginx uses `auth_request` to consult the private catalog broker for the landing page and protected routes. Applications with their own user model exchange the trusted `Remote-*` identity for their existing local session or token format; static applications rely on the edge gate alone.

Every signed-in account has a deliberately small self-service page at `https://bonifacio.work/sso/user/`. It shows only that account's own identity, permitted-service links, and password-change form after current-password verification; it never exposes the subscriber list, account issuance, role or application-grant controls, activation controls, or another user's data. On the signed-in portal, users and administrators see `내 정보`. Chief administrators see `SSO ADMIN`.

Central account management is a separate surface at `https://bonifacio.work/sso/admin/`, available only to `admin` and `chief-admin`. The canonical role hierarchy is `user < admin < chief-admin`; `developer` has been removed. A `chief-admin` reaches every protected application, while `user` and `admin` accounts reach only the applications explicitly checked in the administration console. That console supports per-user app grants, account issuance, one-time temporary password resets, role changes, and activation controls, but deliberately has no signed-in-user password panel: administrators change their own passwords through `/sso/user/` like everyone else. An `admin` can issue a new temporary password for an ordinary user. Only another `chief-admin` can do so for a privileged account. The service generates the 24-character value and displays it once. A user choosing their own new password needs 14–128 characters including a lowercase letter, a digit and a symbol. Public self-registration and email-based recovery remain closed while outbound email and identity recovery are unavailable. The account service is the sole writer of the file-backed directory, avoiding lost updates between independent processes.

The repository contains only the non-secret SSO configuration. Create the real operator files and dedicated user database directory outside Git as described in [`ops/sso/README.md`](ops/sso/README.md). Do not run `docker compose down -v`: the Authelia SQLite and Redis volumes are persistent authentication state.

The edge protects React, Vue, Dukkeobi, DDIT FinalProject, Monitor, Pilgrimage, Multtara, FeelMyRythm, and Garak. Pilgrimage keeps only its documented health, asset, and UUID share routes public. Deployment checks call loopback origins so a login redirect can never be mistaken for application health.

Blog is a separate public read-only application at `/blog/`. Its versioned host route is [`ops/sso/nginx/blog-public.conf`](ops/sso/nginx/blog-public.conf): the edge proxies only to loopback port `5176`, removes identity and credential headers, and rebuilds forwarded headers instead of trusting client input. Blog has no local account or login system.

## Branch authentication contract

Every process, build, and repository Compose invocation resolves authentication
through `scripts/portfolio-auth-mode.sh`:

| Branch | Authentication mode |
| --- | --- |
| `main` | `sso` |
| `dev` | `local` |
| every other branch | rejected |

Branch resolution uses an explicit `PORTFOLIO_BRANCH`, then
`GITHUB_REF_NAME`, then the current Git branch. An explicitly supplied
`PORTFOLIO_AUTH_MODE` must match the table or the command fails closed. CI and
Docker builds always provide both values explicitly. The resulting image keeps
the resolved values as defaults and validates them again at its entrypoint, so
the existing production Compose deployment does not need a new secret or host
setting.

The Vite development server opens the public portfolio directly. In production,
Nginx and the SSO broker select anonymous or authenticated access. The landing
origin serves the appropriate HTML variant. The account service independently
validates every protected API request.

Build the landing page with:

```bash
npm ci
npm run build
```

## Browser text editor

The landing page shows `텍스트 수정` only when the central administrator endpoint confirms an `admin` or `chief-admin`. The edit toolbar reserves space at the top of the viewport. Select a marked field to edit it in a dialog. Save with the button or Ctrl/Cmd + Enter after finishing text composition. Restore a single field or confirm a reset of all drafts for the current account.

Drafts stay on this browser and origin, scoped to the verified central username. The editor reads existing account drafts and writes each changed field separately so two tabs can update different fields. When the same text has changed, review the other tab’s value before choosing which to keep. Unreadable data is preserved until an explicit reset. These edits do not publish changes to other users.

## Local previews on `dev`

Use `npm run dev` for live editing or `npm run build` followed by `npm run preview` for the standalone landing page. These modes have no account, blog or product servers. Opening a service requires its own upstream. Local copy edits are available only when the administrator capability endpoint confirms access.

To preview the landing page and both account screens together, run the following on `dev` after installing dependencies.

```bash
npm run build
npm run preview:accounts
```

Open the loopback URLs printed by the command. This uses two synthetic accounts and a read-only directory. It rejects writes, has no real SSO session and does not connect to operator data. Never enter real credentials. Stop it with Ctrl+C. For repository-local containers, use `npm run compose -- up --build` with isolated configuration and volumes.

For a Docker build outside Compose, inject the branch contract explicitly:

```bash
docker build \
  --build-arg PORTFOLIO_BRANCH=main \
  --build-arg PORTFOLIO_AUTH_MODE=sso \
  --tag bonifacio:main .
```

## Development workflow

Keep only `main` (production) and `dev` (development). Fetch the latest remote `main` and integrate it into `dev` before implementation. Run the local app and preview only from `dev`. CI validates both branches, but registry publishing and the restricted server deployment step run only on `main`. Preserve uncommitted work and unique history before retiring old tool worktrees.
