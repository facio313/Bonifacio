## 2027-01-02 · 포트폴리오 소개 기본값

- 공개 페이지와 로그인한 포털이 같은 소개를 사용한다. `src/site.ts`, `Profile.tsx`, `About.tsx`, `Blog.tsx`와 `index.html`에서 기본 문구를 관리한다. 관리자 편집 내용은 해당 브라우저와 계정에만 적용된다.
- 경력은 주소정보관리시스템, 디지털 주소정보 플랫폼, LH 통합공간정보시스템으로 정리했다. LH 유지보수와 후보지 분석은 같은 시스템에서 기간이 겹쳐 한 항목에 담았다.
- `dev`의 배포 대상 파일로 의존성을 새로 설치해 빌드하고 랜딩 관련 테스트 11건을 통과했다. Chrome에서 비로그인·예시 관리자 화면의 320, 390, 768, 1440px 레이아웃과 새로고침을 확인했다. 운영 확인은 `main` 배포 후 브라우저 저장값이 없는 새 세션에서 진행한다.

## 2026-12-31 · 제출용 포트폴리오 공개

- 사용자 요청으로 첫 방문과 상단 로그인 버튼을 공개하고 운영 배포를 진행한다. 기준은 `dev`와 원격 `main`의 d31e29d다. `dev` 자동 검사 후 같은 커밋을 `main`으로 승격한다.
- `ops/sso/admin/catalog-auth.mjs`는 첫 화면과 동일 이미지에서 빌드한 정적 파일의 읽기만 익명으로 허용한다. `landing-assets.mjs`와 `landing.mjs`가 방문자와 로그인 사용자의 HTML을 구분한다. 인증된 사용자만 본인 서비스 목록을 불러온다. 단일 서비스 이동과 권한 검사를 유지한다.
- `src/components/ApplicationCatalog.tsx`에서 공개할 프로젝트 7개를 선택한다. 개별 서비스 실행에는 기존 계정과 권한이 필요하다. 로그인 버튼의 복귀 주소는 사이트 루트다.
- 개발 빌드, 타입 검사, 브랜치별 인증 검사, Node 66건과 Python 18건이 통과했다. 임시 Nginx와 인증 응답으로 익명·만료·단일 및 복수 권한을 확인했다. Chrome과 WebKit에서 320~1440px 공개 화면, 검색, 로그인 링크, 예시 계정의 내 정보 진입을 확인했다.
- 운영 확인은 해당 `main` 실행의 제한된 서버 배포 단계와 실제 사이트 응답을 대조한다. 배포 전에는 `/`와 `/index.html` 모두 302였다. 배포 후 비로그인 첫 화면과 정적 파일은 200, 계정과 보호 서비스는 로그인으로 이동해야 한다.

## 2026-12-30 · 전체 점검 후 조치

- 개발 기준은 원격 `main` 2990047을 포함한 `dev` d700bb2다. 이 변경의 운영 배포 승인을 받았다. `dev` 검증 후 같은 변경을 `main`으로 승격한다. 실제 배포 결과는 해당 커밋의 GitHub Actions에서 `Request restricted server deployment` 단계와 배포 후 상태를 대조한다.
- 목표는 기존 점검표 A01~18, U01~08, L01~12, C01~11, E01~10, B01~02, X01~06, P01~04, R01의 72건이다. 단일 서비스 이동과 계정 재검증은 유지한다. 사용자 결정에 따라 일반 관리자는 일반 사용자에게만, 최고 관리자는 본인 이외의 계정에 임시 비밀번호를 재발급한다. 본인 변경은 기존 비밀번호를 확인하고 새 비밀번호 14~128자를 요구한다.
- 화면은 `src/components/`와 `ops/sso/admin/public/`, 서버는 `ops/sso/admin/{server,lib,catalog,landing}.mjs`에 반영했다. 관리자 화면·서버는 함께 전환해야 한다. 재발급은 빈 JSON을 받고 서버가 생성한 값을 한 번만 돌려준다. 이름만 바꾸는 요청은 기존 권한을 유지한다. 저장 후 응답을 만들려고 파일을 다시 읽지 않는다.
- 개발 미리보기는 README의 `npm run build` 후 `npm run preview:accounts`로 연다. 실제 계정 자료에 연결하지 않는 읽기 전용 화면이다. 개발용 서버는 보관 작업 폴더를 감시하지 않는다.
- 72건과 기획 제안 6건을 반영했다. 카탈로그는 등록·실제 연결·권한 배정을 구분한다. 같은 구역을 다시 선택할 때 검색 초기화와 이동을 확인했다. WebKit의 탭 간 덮어쓰기는 문구별 저장, 기존 값 비교와 충돌 선택으로 처리했다. 탭 간 잠금 기능이 없으면 같은 문구의 완전히 동시인 저장은 직렬화할 수 없다.
- 개발 빌드와 Vite 설정 타입 검사, 브랜치 검사, Node 64건과 임시 Nginx를 사용한 Python 18건이 통과했다. 임시 사용자와 인증 응답으로 재발급·권한 보존·세션 만료·동시 변경·단일 서비스 장애를 점검했다. 계정 정책 변경 시 운영 Authelia 설정도 14자 기준과 일치하는지 확인해야 한다.
- Chromium·WebKit·Firefox에서 6개 화면과 창 크기 684개 조합의 측정 대상 가로 넘침 및 1024×768 자동 접근성 검사 위반은 0건이다. 등록·편집·연락처는 엔진별 19건을 통과했다. 편집창 초점 복원 지연과 동작 줄이기 모드의 애니메이션 대기를 고치고 반복 확인했다.
- 별도 macOS 시스템 웹뷰에서 임시 계정에 내부 서비스 9개를 연결했다. 전체 보기, 일곱 번째 카드와 링크, 편집 모드 전환 4회, 내 정보·사용자 목록·계정 편집 창 이동을 확인했다. 배율이나 실물 입력기를 바꾸지 않았다.
- 최종 탐색·블로그 시험은 Firefox 36/36, WebKit 35/35, Chromium 35/36이다. Chromium의 L07은 End 스크롤이 끝나기 직전 Home을 누를 때 입력이 무시됐다. 앱 없는 문서에서도 24회 중 22회 재현했다. 스크롤 종료 후 두 크기에서 4회 모두 현재 위치와 구역 표시가 일치했다. 기본 스크롤 키는 가로채지 않는다.
- 실기기·연동 21건은 별도 검증이 필요하다. 실제 Authelia 로그인, Windows·iPad·모바일 기기, macOS Safari 앱·화면 읽기 프로그램을 포함한다. 배포 시 기존 계정과 Redis, SSO 볼륨을 보존한다. 이미지와 별도로 마운트되는 Authelia 설정을 이미지 교체 결과만으로 판단하면 안 된다. 항목별 근거는 이 작업의 결과물 `Bonifacio-remediation.html`, `Bonifacio-remediation.md`, `Bonifacio-regression.json`에 있다.

---

## 2026-12-04 · Bonifacio 서비스 중계 포털

요청 범위는 로그인 후 서비스 선택, 목적지 연결, 장애 복구와 전송·인증 비용 개선이다. 작업 순서는 권한별 탐색과 개별 링크, 최초 로딩과 정적 파일 전송, 인증 요청의 중복 읽기, 통합 검증으로 잡았다. 개발 체크아웃은 `/Users/cksmacbook/Developer/Projects/Bonifacio`의 `dev`다. 작업 시작 시 가져온 `origin/main`은 `2990047`이고 `dev` 기준 `dd36d6a`에 포함되어 있었다. 포털 변경의 검증 기준 브랜치는 `dev`다.

- 첫 화면과 Works는 같은 계정별 카탈로그 응답을 사용한다. 허용된 내부 서비스와 외부 링크를 검색할 수 있고, 첫 화면 바로가기와 내 정보에서 등록된 실제 주소로 이동한다. 세션 만료, 접근 거부, 서버 오류와 목록 변경에 대한 복구 경로가 있다. 등록 응답을 잃으면 목록을 재조회하고 같은 요청을 자동으로 재전송하지 않는다.
- 기본 서비스 하나에 대한 원본 서버의 즉시 이동을 유지한다. 런타임 앱은 계정 API가 검증한 주소로 이동한다. Blog 영역이 화면에 들어올 때 공개 목록 API를 조회하고 글 상세 페이지로 연결한다.
- 빌드 시 Brotli/gzip을 만들고 랜딩 서버에서 조건부 요청과 HEAD를 처리한다. 앱 목록과 사용자 파일 내용이 같을 때만 파싱을 재사용한다. 권한 검사는 현재 계정 파일을 다시 읽으며, 읽기 한도를 넘기는 카탈로그 저장은 교체 전에 거절한다.
- 로컬 원본에서 HTML·JS·CSS 응답 본문의 합은 이전 빌드 290,709바이트, 최종 빌드 Brotli 84,065바이트였다. 재방문 HTML은 304와 본문 0바이트였다. 임시 계정 100개·앱 25개로 등록된 서비스에 접근한 시험에서 요청당 카탈로그 파일 읽기는 205회에서 4회로 줄었고 계정 파일은 양쪽 모두 1회 읽었다.
- Node 22로 타입 검사·빌드와 SSO/포털 테스트 55개가 통과했다. 브랜치 인증 모드 검사 통과, Python 테스트 17개 통과·Nginx 실행 파일을 요구하는 1개 건너뜀. Playwright는 임시 계정과 로컬 원본으로 실제 목적지 이동과 역할별 메뉴를 확인했다. 별도 브라우저 응답 예시로 앱 80개의 검색·더 보기, 로그인 복귀, 저장 응답 유실, 블로그 글 연동을 확인했다.
- 운영 배포와 실계정 통과 시험은 별도다. 이 환경에는 Docker와 Nginx 실행 파일이 없다. 릴리스 때는 두 컨테이너와 실제 프록시를 통과하는 압축, SSO 세션 복귀, 발행 글 링크를 확인한다.

## 2026-11-12 main/dev policy migration

- User-authorized scope: preserve the latest production main and migrate implementation/local execution to dev; do not publish or deploy this policy change to main.
- Current contract: main=sso, dev=local; other branches fail closed. CI validates both branches, and production publishing/deployment is main-only. Earlier dated tool-branch/dev-retirement notes below are historical, not current operating instructions.
- Preservation: all remote refs were saved in a verified Git bundle outside the repository before changes. Original worktrees and dirty/untracked files were not overwritten; staging uses a separate dev checkout. Dependabot proposals remain archived, not merged.
- History: two codex patches already match main (git cherry minus). The old Garak route patch is superseded by main's app-grant ACL and existing card; an explicit history-only merge preserves all three commits without restoring the old user-only ACL.
- Local verification: Canonical resolver matrix and main-local-run rejection passed; 46 Node SSO/policy tests passed. Python SSO suite passed 17 tests with 1 existing nginx-dependent skip (nginx is unavailable locally). Dev-mode typecheck/build and workflow YAML parsing passed.
- Validation and remote commit evidence are recorded outside Git under ~/.local/share/cks-main-dev-migration/2026-11-12/Bonifacio/. Original-worktree checkout/retirement is coordinated separately after preservation checks.

---

