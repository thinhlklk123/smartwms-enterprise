import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

/**
 * `npm run build` tạo bản nhiều tệp cho website; `npm run build:single` gói tất cả vào một index.html.
 * BUILD_ID: mã của lần đóng gói; WEB_LINK: địa chỉ website; CLAUDE_LINK: liên kết của bản trong Claude.
 * Để trống nếu không có. CAMERA=0: bản đặt ở nơi không cho dùng camera trực tiếp, máy quét đọc mã từ ảnh.
 */
export default defineConfig(({ mode }) => { const env = loadEnv(mode, '.', ['BUILD_ID', 'WEB_LINK', 'CLAUDE_LINK', 'CAMERA']); return {
  base: './',
  plugins: [react(), tailwindcss(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  define: { __BUILD__: JSON.stringify(env.BUILD_ID ?? 'dev'), __WEB_LINK__: JSON.stringify(env.WEB_LINK ?? ''), __CLAUDE_LINK__: JSON.stringify(env.CLAUDE_LINK ?? ''), __CAMERA__: String(env.CAMERA !== '0'), __SITE__: String(mode !== 'single') },
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist', chunkSizeWarningLimit: 2000 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
} })
