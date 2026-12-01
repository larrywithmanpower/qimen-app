// 星盤圖用的符號與行星推開算法（放在元件檔外面，給測試和其他頁共用）

// 符號後面加 \uFE0E（文字樣式選擇符），避免 iPhone 把星座符號畫成彩色表情符號
export const T = '\uFE0E'
export const SIGN_GLYPH = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'].map((g) => g + T)
export const PLANET_GLYPH: Record<string, string> = {
  sun: '☉', moon: '☽', mercury: '☿', venus: '♀', mars: '♂', jupiter: '♃', saturn: '♄', uranus: '♅', neptune: '♆', pluto: '♇',
}

const MIN_GAP = 8 // 行星符號在圖上至少相隔幾度，太近就往兩邊推開
const norm = (x: number) => ((x % 360) + 360) % 360

// 把行星的顯示角度推開，避免符號疊在一起；回傳每顆行星畫在哪個黃經
// 做法：擠在一起的行星當成一群，以這群的中心為準、每顆間隔 gap 重新排；排完跟隔壁群又太近就合併再排，直到都分開
export function spread(lons: number[], gap = MIN_GAP): number[] {
  const n = lons.length
  if (n < 2) return lons.map(norm)
  const order = lons.map((l, i) => ({ i, l: norm(l) })).sort((a, b) => a.l - b.l)
  // 從最大的空隙後面開始排，才不會把跨 0° 的一群切成兩半
  let start = 0
  let best = -1
  for (let k = 0; k < n; k++) {
    const g = norm(order[(k + 1) % n].l - order[k].l)
    if (g > best) { best = g; start = (k + 1) % n }
  }
  const seq = [...order.slice(start), ...order.slice(0, start)]
  const base = seq[0].l
  const rel = seq.map((o) => norm(o.l - base)) // 0 起算、遞增
  let groups = rel.map((v) => ({ items: [v], center: v }))
  const layout = (g: { items: number[]; center: number }) => g.items.map((_, k) => g.center + (k - (g.items.length - 1) / 2) * gap)
  for (let iter = 0; iter < n; iter++) {
    let merged = false
    const next: typeof groups = []
    for (const g of groups) {
      const prev = next[next.length - 1]
      if (prev) {
        const a = layout(prev), b = layout(g)
        if (b[0] - a[a.length - 1] < gap) {
          const items = [...prev.items, ...g.items]
          next[next.length - 1] = { items, center: items.reduce((x, y) => x + y, 0) / items.length }
          merged = true
          continue
        }
      }
      next.push(g)
    }
    groups = next
    if (!merged) break
  }
  const pos = groups.flatMap(layout).map((v) => norm(v + base))
  const out: number[] = []
  seq.forEach((o, k) => { out[o.i] = pos[k] })
  return out
}

