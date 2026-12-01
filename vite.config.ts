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
      // 離線才用預存的那份（index.html 照樣預存，離線一樣打得開）
      workbox: {
        navigateFallback: null,
        directoryIndex: null,
        runtimeCaching: [{
          urlPattern: ({ request }) => request.mode === 'navigate',
          // 只上網拿、不另存一份：離線時用目前快取那一版的 index.html，跟它預存的 JS 一定是同一版
          handler: 'NetworkOnly',
          options: { precacheFallback: { fallbackURL: 'index.html' } },
        }],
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
        type: 'module'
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
