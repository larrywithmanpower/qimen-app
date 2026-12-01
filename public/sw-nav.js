// 換頁（打開網站）的處理：先上網拿最新的 index.html
// 3 秒沒回應或離線 → 改用預存的 index.html（跟這個 service worker 預存的 JS 一定是同一版，不會對不上）
// 不另外存一份最新的 index.html：那份可能比預存的 JS 新，離線打開會整頁空白

// 舊版（12-01 之前）另存過一份首頁，用不到了，清掉
self.addEventListener('activate', (e) => { e.waitUntil(caches.delete('ml-pages')) })

const precachedIndex = () => caches.match(new URL('index.html', self.registration.scope).href, { ignoreSearch: true })

self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return
  // 只接網站本身的頁面：網址最後一段有副檔名（.xml、.svg、.webp…）且不是 .html 的，不接手
  // （不能看 Accept：瀏覽器打開任何網址都會說要 text/html）
  const path = new URL(e.request.url).pathname
  if (path.startsWith('/__/')) return // Firebase 自己的網址（登入處理等）
  const last = path.split('/').pop() || ''
  if (/\.[a-z0-9]+$/i.test(last) && !/\.html$/i.test(last)) return
  // 這裡回應了，就不讓後面 Workbox 的預存規則再回應一次（會報錯）
  e.stopImmediatePropagation()
  e.respondWith(new Promise((resolve) => {
    let done = false
    const finish = (r) => { if (!done && r) { done = true; resolve(r) } }
    const timer = setTimeout(() => { precachedIndex().then(finish) }, 3000)
    fetch(e.request)
      .then((r) => { clearTimeout(timer); finish(r) })
      .catch(() => { clearTimeout(timer); precachedIndex().then((r) => finish(r || Response.error())) })
  }))
})
