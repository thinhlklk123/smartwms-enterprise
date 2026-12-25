/**
 * Đóng gói website vào `web/out`: trang tĩnh trong `site/`, hàm máy chủ trong `netlify/functions/`.
 * Khi Netlify tự dựng từ GitHub thì chỉ dùng `site/`, địa chỉ trang lấy từ biến URL của Netlify. Dựng trên máy để
 * tự đưa cả thư mục `web/out` lên thì ghi địa chỉ:
 *   WEB_LINK=https://ten-trang.netlify.app npm run build:web
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { rolldown } from 'rolldown'

const out = 'web/out'
const site = `${out}/site`
const link = (process.env.WEB_LINK ?? (process.env.NETLIFY && process.env.URL) ?? '').replace(/\/$/, '')
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] }).sort()
const sum = createHash('sha256')
for (const f of [...walk('src'), 'index.html', 'package-lock.json', 'vite.config.ts', 'netlify.toml', ...walk('web').filter((f) => !f.startsWith(out) && !f.endsWith('.zip'))]) sum.update(f).update(readFileSync(f))
const v = sum.update(link).digest('hex').slice(0, 12)

rmSync(out, { recursive: true, force: true })
execFileSync('npx', ['vite', 'build', '--outDir', site, '--emptyOutDir', '--logLevel', 'warn'], { stdio: 'inherit', env: { ...process.env, BUILD_ID: v, WEB_LINK: link } })

const name = 'SmartWMS, phần mềm mô phỏng quản lý kho pallet'
const about = 'Mở là dùng ngay trên trình duyệt: nhập hàng, cất lên kệ AS/RS, cấp phát FEFO, quét mã bằng điện thoại, kiểm kê và xuất kho. Toàn bộ dữ liệu là giả định phục vụ học tập.'
const head = [
  `<meta name="description" content="${about}" />`, '<meta name="theme-color" content="#0F1B33" />', '<link rel="icon" href="favicon.svg" type="image/svg+xml" />',
  `<meta property="og:title" content="${name}" />`, `<meta property="og:description" content="${about}" />`, '<meta property="og:type" content="website" />', '<meta property="og:locale" content="vi_VN" />',
  ...(link ? [`<meta property="og:url" content="${link}/" />`, `<meta property="og:image" content="${link}/anh-chia-se.png" />`, '<meta property="og:image:width" content="1200" />', '<meta property="og:image:height" content="630" />', '<meta name="twitter:card" content="summary_large_image" />'] : []),
].join('\n')
const html = readFileSync(`${site}/index.html`, 'utf8').replace(/<meta name="claude:search"[^>]*>/, head)
if (!html.includes('og:title')) throw new Error('Chưa chèn được thẻ chia sẻ vào index.html')
writeFileSync(`${site}/index.html`, html)
writeFileSync(`${site}/version.json`, JSON.stringify({ v }))
for (const f of ['favicon.svg', 'anh-chia-se.png', 'ma-nguon.zip']) if (existsSync(`web/${f}`)) cpSync(`web/${f}`, `${site}/${f}`)

if (!existsSync(`${site}/ma-nguon.zip`)) throw new Error('Thiếu web/ma-nguon.zip, trang có nút tải mã nguồn')
mkdirSync(`${out}/netlify/functions`, { recursive: true })
const b = await rolldown({ input: 'web/functions/kho.mjs', platform: 'node' })
await b.write({ file: `${out}/netlify/functions/kho.mjs`, format: 'esm', codeSplitting: false })
const conf = readFileSync('netlify.toml', 'utf8')
writeFileSync(`${out}/netlify.toml`, `[build]\n  publish = "site"\n\n[functions]\n  directory = "netlify/functions"\n\n${conf.slice(conf.indexOf('[[headers]]'))}`)
console.log(`Bản ${v}: ${walk(out).map((f) => `${f.slice(out.length + 1)} ${Math.round(statSync(f).size / 1024)} KB`).join(', ')}`)
