// 星盤圖用的符號與行星推開算法（放在元件檔外面，給測試和其他頁共用）

// 符號後面加 \uFE0E（文字樣式選擇符），避免 iPhone 把星座符號畫成彩色表情符號
export const T = '\uFE0E'
export const SIGN_GLYPH = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'].map((g) => g + T)
export const PLANET_GLYPH: Record<string, string> = {
  sun: '☉', moon: '☽', mercury: '☿', venus: '♀', mars: '♂', jupiter: '♃', saturn: '♄', uranus: '♅', neptune: '♆', pluto: '♇',
}

// 星盤圖上的行星符號：自己畫線條，不用字型（同一個字在不同電腦的寬高不一樣，會疊在一起）
// 座標以符號中心為 0，連同線條粗細都在 GLYPH_BOX 見方以內
export const GLYPH_BOX = 16
export const GLYPH_STROKE = 1.5
const ring = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
export const PLANET_PATH: Record<string, string> = {
  sun: `${ring(0, 0, 6.6)}${ring(0, 0, .5)}`,
  moon: 'M-2.6 -7A7 7 0 1 1 -2.6 7A8.6 8.6 0 0 0 -2.6 -7Z',
  mercury: `${ring(0, -1.2, 3.2)}M-3.4 -7.2A3.4 2.8 0 0 0 3.4 -7.2M0 2V7.2M-2.8 4.6H2.8`,
  venus: `${ring(0, -3, 4.2)}M0 1.2V7.2M-3 4.2H3`,
  mars: `${ring(-1.9, 1.9, 4.8)}M1.5 -1.5L6.8 -6.8M2.4 -6.8H6.8V-2.4`,
  jupiter: 'M-5.6 -4.4C-4.8 -7.8 .6 -7.8 .4 -3.8C.2 -.2 -2.8 2.4 -6 3H6.4M3 -6.6V7.2',
  saturn: 'M-2.8 -7.2V3.8M-5.6 -4.8H1M-2.8 -.6C-1.4 -3 3.8 -3 3.8 .4C3.8 2.8 1.2 3.6 1.4 5.6C1.6 7.4 3.8 7.2 4.8 6',
  uranus: `M-4.8 -7V1.4M4.8 -7V1.4M-4.8 -2.8H4.8M0 -7V2.8${ring(0, 5, 2.2)}`,
  neptune: 'M-5.6 -6.8V-3.6A5.6 5 0 0 0 5.6 -3.6V-6.8M0 -7.2V7.2M-3 4.6H3',
  pluto: 'M-3.8 7V-6.8H.6A3.6 3.6 0 0 1 .6 .4H-3.8M-3.8 7H4.6',
}

export const R_PLANET = 136 // 行星符號畫在這個半徑上
// 行星符號至少相隔幾度，太近就往兩邊推開。兩個正方形不管擺在哪個方向都不碰到，
// 中心距離要大於對角線（16×√2＝22.7）；半徑 136 上隔 10 度是 23.7
export const MIN_GAP = 10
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

