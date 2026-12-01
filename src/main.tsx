import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore: virtual module
import { registerSW } from 'virtual:pwa-register'

// 有新版時不馬上重新整理：只在「回到首頁、首頁問題欄是空的、沒在打字」時才換
// 其他頁可能有填一半的表單、AI 解讀、追問紀錄（只存在記憶體），重新整理會不見，所以一律不換
// 部署後第一次打開本來就會拿到新版（vite.config.ts 的 NetworkFirst），這裡只管「開著網頁時剛好部署」的情況
let pending = false
const atHome = () => ['', '#', '#/'].includes(location.hash)
const homeIdle = () => {
  const typing = document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')
  const asked = [...document.querySelectorAll<HTMLInputElement>('.ml-hm-input')].some((el) => el.value.trim())
  return !typing && !asked
}
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() { pending = true; tryApply() },
})
function tryApply() { if (pending && atHome() && homeIdle()) { pending = false; updateSW(true) } }
// 換頁後等畫面換好再判斷
window.addEventListener('hashchange', () => setTimeout(tryApply, 300))

const MingliApp = lazy(() => import('./mingli/MingliApp.tsx'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <MingliApp />
    </Suspense>
  </StrictMode>,
)
