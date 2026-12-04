import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => ({
  define: {
    __LOCAL_PORTFOLIO__: loadEnv(mode, '.', 'PORTFOLIO_AUTH_MODE').PORTFOLIO_AUTH_MODE === 'local',
  },
  plugins: [react(), tailwindcss()],
}))
