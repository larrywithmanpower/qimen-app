import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore: virtual module
import { registerSW } from 'virtual:pwa-register'

// 有新版時不馬上重新整理：正在打字、或表單填了一半就先等，換頁（網址 # 後面變了）時才換新版
// 部署後第一次打開本來就會拿到新版（vite.config.ts 的 NetworkFirst），這裡只管「開著網頁時剛好部署」的情況
const isField = (el: Element | null) => !!el?.matches('input, textarea, select, [contenteditable="true"]')
const hasDraft = () => [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type=checkbox]):not([type=radio]), textarea')].some((el) => el.value !== el.defaultValue)
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    const apply = () => updateSW(true)
    if (!isField(document.activeElement) && !hasDraft()) return apply()
    window.addEventListener('hashchange', apply, { once: true })
  },
})

const MingliApp = lazy(() => import('./mingli/MingliApp.tsx'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <MingliApp />
    </Suspense>
  </StrictMode>,
)
