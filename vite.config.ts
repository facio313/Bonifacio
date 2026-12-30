import { defineConfig, loadEnv, type Connect } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Vite's SPA fallback would reopen the landing page for every external
// service. Leave JSON requests alone so the portal can detect a static preview.
function standalonePages({ middlewares }: { middlewares: Connect.Server }) {
  middlewares.use((request, response, next) => {
    const path = request.originalUrl?.split('?', 1)[0]
    if (!path || path === '/' || !path.endsWith('/')) {
      next()
      return
    }
    response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    response.end(`<!doctype html><html lang="ko"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>단독 미리보기 · Bonifacio</title>
      <style>body{font:1rem/1.7 system-ui;margin:10vh auto;padding:0 1.5rem;max-width:34rem;color:#222}a{color:#5223b1}</style>
      <main><h1>단독 미리보기</h1><p>이 화면은 별도 서버가 필요합니다. 현재는 첫 화면과 서비스 목록만 볼 수 있습니다.</p>
      <p>예시 계정으로 내 정보와 사용자 관리를 보려면 개발 빌드 후 <code>npm run preview:accounts</code>를 실행하세요.</p>
      <a href="/#works">서비스 목록으로 돌아가기</a></main></html>`)
  })
}

export default defineConfig(({ mode }) => {
  const local = loadEnv(mode, '.', 'PORTFOLIO_AUTH_MODE').PORTFOLIO_AUTH_MODE === 'local'
  return {
    define: { __LOCAL_PORTFOLIO__: local },
    server: { watch: { ignored: ['**/worktrees/**', '**/.runtime/**'] } },
    plugins: [
      react(), tailwindcss(),
      local && {
        name: 'standalone-service-pages',
        configureServer: standalonePages,
        configurePreviewServer: standalonePages,
      },
    ],
  }
})
