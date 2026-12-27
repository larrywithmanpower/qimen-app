// 本命星盤圖：外圈 12 星座、中圈十二宮線、行星符號、中心相位線。上升放在左邊（9 點鐘），黃經逆時針增加
import type { NatalChart } from './engine'
import { SIGNS } from './engine'
import { GLYPH_STROKE, PLANET_PATH, R_PLANET, SIGN_GLYPH, spread } from './wheel'

const C = 200
const R_OUT = 192
const R_SIGN = 160
const R_HOUSE_IN = 76
const R_ASPECT = 72

const norm = (x: number) => ((x % 360) + 360) % 360

export default function ChartWheel({ chart }: { chart: NatalChart }) {
  // 不知道時間時沒有上升，把牡羊 0° 放左邊
  const base = chart.asc?.lon ?? 0
  const pt = (lon: number, r: number) => {
    const a = ((180 + (lon - base)) * Math.PI) / 180
    return [C + r * Math.cos(a), C - r * Math.sin(a)] as const
  }
  const shown = spread(chart.planets.map((p) => p.lon))
  const byId = Object.fromEntries(chart.planets.map((p) => [p.id, p.lon]))
  const aspects = chart.aspects.filter((a) => a.a !== 'asc' && a.a !== 'mc' && a.b !== 'asc' && a.b !== 'mc')

  return (
    <svg className="ml-wheel" viewBox="0 0 400 400" role="img" aria-label="本命星盤圖" data-testid="ml-astro-wheel" data-asc={chart.asc?.lon.toFixed(3)}>
      <circle className="ml-wheel-ring" cx={C} cy={C} r={R_OUT} />
      <circle className="ml-wheel-ring" cx={C} cy={C} r={R_SIGN} />
      <circle className="ml-wheel-ring ml-wheel-faint" cx={C} cy={C} r={R_HOUSE_IN} />
      {SIGNS.map((name, i) => {
        const [x1, y1] = pt(i * 30, R_SIGN)
        const [x2, y2] = pt(i * 30, R_OUT)
        const [gx, gy] = pt(i * 30 + 15, (R_SIGN + R_OUT) / 2)
        return (
          <g key={name} data-testid="ml-wheel-sign">
            <line className="ml-wheel-line" x1={x1} y1={y1} x2={x2} y2={y2} />
            <text className="ml-wheel-sign" x={gx} y={gy} textAnchor="middle" dominantBaseline="central">{SIGN_GLYPH[i]}<title>{name}座</title></text>
          </g>
        )
      })}
      {chart.cusps?.map((lon, i) => {
        const [x1, y1] = pt(lon, R_HOUSE_IN)
        const [x2, y2] = pt(lon, R_SIGN)
        const next = chart.cusps![(i + 1) % 12]
        const [nx, ny] = pt(lon + norm(next - lon) / 2, R_HOUSE_IN + 11)
        const axis = i === 0 || i === 3 || i === 6 || i === 9
        return (
          <g key={i} data-testid="ml-wheel-house">
            <line className={`ml-wheel-line${axis ? ' ml-wheel-axis' : ''}`} x1={x1} y1={y1} x2={x2} y2={y2} />
            <text className="ml-wheel-hnum" x={nx} y={ny} textAnchor="middle" dominantBaseline="central">{i + 1}</text>
          </g>
        )
      })}
      {aspects.map((a, i) => {
        const [x1, y1] = pt(byId[a.a], R_ASPECT)
        const [x2, y2] = pt(byId[a.b], R_ASPECT)
        const tense = a.kind === '四分' || a.kind === '對分'
        return a.kind === '合' ? null : <line key={i} className={`ml-wheel-asp${tense ? ' ml-wheel-asp-hard' : ''}`} x1={x1} y1={y1} x2={x2} y2={y2} />
      })}
      {chart.planets.map((p, i) => {
        const [tx, ty] = pt(p.lon, R_SIGN)
        const [tx2, ty2] = pt(p.lon, R_SIGN - 6)
        const [gx, gy] = pt(shown[i], R_PLANET)
        const [dx, dy] = pt(shown[i], R_PLANET - 21)
        return (
          <g key={p.id} data-testid="ml-wheel-planet" data-id={p.id} data-lon={p.lon.toFixed(2)} data-shown={shown[i].toFixed(2)}>
            <line className="ml-wheel-tick" x1={tx} y1={ty} x2={tx2} y2={ty2} />
            <g className="ml-wheel-planet" transform={`translate(${gx} ${gy})`}>
              <title>{p.name}</title>
              <path className="ml-wheel-halo" d={PLANET_PATH[p.id]} strokeWidth={GLYPH_STROKE + 4} />
              <path d={PLANET_PATH[p.id]} strokeWidth={GLYPH_STROKE} />
            </g>
            <text className="ml-wheel-deg" x={dx} y={dy} textAnchor="middle" dominantBaseline="central">{p.deg}°{p.retro ? 'R' : ''}</text>
          </g>
        )
      })}
      {chart.asc && (() => {
        // 「上升」寫在左邊水平線下面；那裡有行星就改寫上面，兩邊都有就放中間圓裡
        const near = (from: number, to: number) => shown.some((l) => { const d = norm(l - chart.asc!.lon); return d >= from && d <= to })
        const y = !near(0, 13) ? C + 13 : !near(347, 360) ? C - 7 : null
        return y === null
          ? <text className="ml-wheel-asc" x={C - R_ASPECT + 3} y={C - 7}>上升</text>
          : <text className="ml-wheel-asc" x={C - R_SIGN + 7} y={y}>上升</text>
      })()}
    </svg>
  )
}
