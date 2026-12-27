// 抽樣 29,220 張虛構盤：1940～2019 每天一張、時辰輪流。npm run bazi-sample，不在平常測試裡
import { expect, it } from 'vitest'
import { buildBazi } from '../src/mingli/bazi/engine'
import { judge } from '../src/mingli/bazi/judge'

const WANT = { 弱: 54.4, 強: 27.1, 中和: 16.4, 從弱: 1.5, 從強: 0.6 } // 規則檔 2.3 的分布

it('每張都有強弱、格局、喜忌，分布差距在 0.5 個百分點內', () => {
  const count: Record<string, number> = {}
  const bad: string[] = []
  let n = 0, low = 0
  for (let t = Date.UTC(1940, 0, 1); t <= Date.UTC(2019, 11, 31); t += 864e5, n++) {
    const d = new Date(t), hour = (n * 7) % 24 // 每天跳 7 小時；用 n % 12 會跟 12 天一輪的日支綁死
    const chart = buildBazi({ date: d.toISOString().slice(0, 10), time: `${String(hour).padStart(2, '0')}:30`, timeIndex: null, gender: '男' })
    const r = judge(chart.pillars.map((p) => p.stem + p.branch))
    if (!r.strength || !r.pattern.name || !r.use || !r.like.length || r.like.length + r.avoid.length + r.neutral.length !== 5) bad.push(d.toISOString().slice(0, 10))
    count[r.strength] = (count[r.strength] ?? 0) + 1
    if (r.certainty.strength.level === '低') low++
  }
  const got = Object.fromEntries(Object.entries(count).map(([k, v]) => [k, +((v / n) * 100).toFixed(2)]))
  console.log(n, got, '把握低', ((low / n) * 100).toFixed(1) + '%')
  expect(n).toBe(29220)
  expect(bad).toEqual([])
  for (const [k, v] of Object.entries(WANT)) expect(Math.abs(got[k] - v), k).toBeLessThanOrEqual(0.5)
}, 120000)
