// 換頁（打開網站）的處理：先上網拿最新的 index.html
// 3 秒沒回應或離線 → 改用預存的 index.html（跟這個 service worker 預存的 JS 一定是同一版，不會對不上）
// 不另外存一份最新的 index.html：那份可能比預存的 JS 新，離線打開會整頁空白

// 舊版（12-01 之前）另存過一份首頁，用不到了，清掉
self.addEventListener('activate', (e) => { e.waitUntil(caches.delete('ml-pages')) })

const precachedIndex = () => caches.match(new URL('index.html', self.registration.scope).href, { ignoreSearch: true })

self.addEventListener('fetch', (e) => {
  // 只接「打開網頁」：直接開圖片、sitemap 這類網址不接手
  if (e.request.mode !== 'navigate' || !(e.request.headers.get('accept') || '').includes('text/html')) return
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
