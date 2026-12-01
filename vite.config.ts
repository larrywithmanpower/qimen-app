import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import Sitemap from 'vite-plugin-sitemap'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // 新版什麼時候換由 src/main.tsx 決定（不在打字時才換）
      includeAssets: ['favicon.ico', 'pwa-192x192.svg', 'pwa-512x512.svg'],
      // 打開網站先上網拿最新的 index.html，部署後第一次打開就是新版，不會出現舊版＋破圖
      // 3 秒沒回應或離線才用預存的那份（跟預存的 JS 同一版）；做法寫在 public/sw-nav.js
      workbox: {
        navigateFallback: null,
        directoryIndex: null,
        // 注意：打開網站頁面（網址沒有副檔名或是 .html）由 sw-nav.js 處理、不會交給 Workbox；直接開 .xml、圖片這類網址，或 Firebase 自己的 /__/ 網址，才會到 Workbox
        // 不要加 navigateFallback：它會套到直接開的 sitemap、圖片網址，離線時又回網站首頁
        importScripts: ['sw-nav.js'],
        globIgnores: ['**/sw-nav.js'],
      },
      manifest: {
        name: '星墨命理',
        short_name: '星墨命理',
        description: '塔羅、梅花易數、紫微斗數的白話解讀，每段都附依據，查得到出處',
        theme_color: '#111014',
        background_color: '#111014',
        display: 'standalone',
        icons: [
          {
            src: 'pwa-192x192.svg',
            sizes: '192x192',
            type: 'image/svg+xml'
          },
          {
            src: 'pwa-512x512.svg',
            sizes: '512x512',
            type: 'image/svg+xml'
          },
          {
            src: 'pwa-512x512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      },
      devOptions: {
        enabled: true,
        type: 'module',
        // 開發模式沒有打包檔可預存（上面關掉了 navigateFallback），不開這個會讓 dev-sw.js 回 500、主控台報錯；正式打包不受影響
        suppressWarnings: true,
      }
    }),
    Sitemap({
      hostname: 'https://mingli-yuxuan.web.app/',
    })
  ],
  base: '/',
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-mingli': ['iztro', 'lunar-javascript'],
        },
      },
    },
  },
})
