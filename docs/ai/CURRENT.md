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

