import { defineConfig } from 'vitest/config'

// 八字抽樣盤專用（不在 npm test 裡）：npm run bazi-sample
export default defineConfig({ test: { include: ['scripts/**/*.sample.ts'], environment: 'node' } })
