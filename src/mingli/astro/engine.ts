import * as A from 'astronomy-engine'

// 本命星盤計算：行星黃經、上升、天頂、Placidus 十二宮、相位。只算不解讀，不叫 AI
// 行星用 astronomy-engine（MIT，VSOP87／NOVAS），12-01 與歐巴馬星盤對 astro-seek 誤差 ≤1 分

export const SIGNS = ['牡羊', '金牛', '雙子', '巨蟹', '獅子', '處女', '天秤', '天蠍', '射手', '摩羯', '水瓶', '雙魚'] as const
export type Sign = (typeof SIGNS)[number]

export const PLANETS = [
  ['sun', '太陽', 'Sun'], ['moon', '月亮', 'Moon'], ['mercury', '水星', 'Mercury'], ['venus', '金星', 'Venus'],
  ['mars', '火星', 'Mars'], ['jupiter', '木星', 'Jupiter'], ['saturn', '土星', 'Saturn'],
  ['uranus', '天王星', 'Uranus'], ['neptune', '海王星', 'Neptune'], ['pluto', '冥王星', 'Pluto'],
] as const
export type PlanetId = (typeof PLANETS)[number][0]

export interface BirthInput {
  y: number; m: number; d: number
  hh: number; mm: number // 出生證明上的當地時間（含當年夏令時間）
  timeKnown?: boolean // false＝不知道出生時間：用當地中午算，不給上升、天頂、宮位
  tz: string // IANA 時區，例 Asia/Taipei；台灣 1945～1979 的夏令時間由瀏覽器內建時區資料處理
  lat: number; lon: number // 北緯、東經為正
}

export interface Position { lon: number; sign: Sign; deg: number; min: number }
export interface PlanetPos extends Position { id: PlanetId; name: string; house: number | null; retro: boolean }
export interface Aspect { a: PlanetId | 'asc' | 'mc'; b: PlanetId | 'asc' | 'mc'; kind: AspectKind; orb: number }
export type AspectKind = '合' | '六分' | '四分' | '三分' | '對分'

export interface NatalChart {
  utc: Date
  planets: PlanetPos[]
  timeKnown: boolean
  // 不知道出生時間時以下三項是 null、行星 house 是 null、相位不含上升天頂
  asc: Position | null
  mc: Position | null
  cusps: number[] | null // 1～12 宮宮頭黃經，cusps[0] 是第 1 宮
  houseSystem: 'Placidus' | 'Porphyry' | null
  // 不知道出生時間時，月亮一天會走約 13°：當天 00:00 與最後一刻的月亮位置
  moonRange: [Position, Position] | null
  // 不知道出生時間時，當天 00:00 跟最後一刻星座不同的個人行星（換星座那天）；兩個星座都可能
  signRange: Partial<Record<'sun' | 'moon' | 'mercury' | 'venus' | 'mars', [Position, Position]>>
  aspects: Aspect[]
}

const RAD = Math.PI / 180
const norm = (x: number) => ((x % 360) + 360) % 360

export function position(lon: number): Position {
  const l = norm(lon)
  const s = Math.floor(l / 30)
  // 分數直接捨去不四捨五入，跟 astro-seek、astro.com 顯示一致（29°59.99′ 仍是 29°59′，不跳到下一個星座）
  const totalMin = Math.floor((l - s * 30) * 60 + 1e-9)
  return { lon: l, sign: SIGNS[s], deg: Math.floor(totalMin / 60), min: totalMin % 60 }
}

// 當地時間（含夏令時間）→ UTC：先當作 UTC，再用該地當下的時差修正兩次
export function localToUtc(b: Pick<BirthInput, 'y' | 'm' | 'd' | 'hh' | 'mm' | 'tz'>): Date {
  const guess = Date.UTC(b.y, b.m - 1, b.d, b.hh, b.mm)
  let t = guess
  for (let i = 0; i < 2; i++) t = guess - offsetMin(b.tz, new Date(t)) * 60000
  return new Date(t)
}

function offsetMin(tz: string, at: Date): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(at).map((x) => [x.type, x.value]),
  )
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute)
  return Math.round((asUtc - Math.floor(at.getTime() / 60000) * 60000) / 60000)
}

function planetLon(body: string, t: Date): number {
  if (body === 'Sun') return A.SunPosition(t).elon
  if (body === 'Moon') return A.EclipticGeoMoon(t).lon
  return A.Ecliptic(A.GeoVector(body as A.Body, t, true)).elon
}

// 上升、天頂與宮頭。緯度超過 ±66° Placidus 無解，改用 Porphyry（上升到天頂三等分）
function houses(t: Date, lat: number, lon: number) {
  const ramc = norm(A.SiderealTime(t) * 15 + lon) * RAD
  const eps = A.e_tilt(A.MakeTime(t)).tobl * RAD
  const phi = lat * RAD
  const toLon = (ra: number) => norm(Math.atan2(Math.sin(ra), Math.cos(ra) * Math.cos(eps)) / RAD)
  const mc = toLon(ramc)
  const asc = norm(Math.atan2(Math.cos(ramc), -(Math.sin(ramc) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps))) / RAD)

  let c11: number, c12: number, c2: number, c3: number
  let system: NatalChart['houseSystem'] = 'Placidus'
  if (Math.abs(lat) < 66) {
    // Placidus：宮頭在半晝（夜）弧的三分點，疊代求解
    const cusp = (f: number, above: boolean) => {
      let ra = ramc + (above ? f : 1 + f) * (Math.PI / 2)
      for (let i = 0; i < 60; i++) {
        const dec = Math.asin(Math.sin(eps) * Math.sin(toLon(ra) * RAD))
        const ad = Math.asin(Math.max(-1, Math.min(1, Math.tan(phi) * Math.tan(dec))))
        ra = above ? ramc + f * (Math.PI / 2 + ad) : ramc + Math.PI - f * (Math.PI / 2 - ad)
      }
      return toLon(ra)
    }
    c11 = cusp(1 / 3, true); c12 = cusp(2 / 3, true); c2 = cusp(2 / 3, false); c3 = cusp(1 / 3, false)
  } else {
    system = 'Porphyry'
    const q = norm(asc - mc) / 3
    c11 = norm(mc + q); c12 = norm(mc + 2 * q)
    const q2 = norm(mc + 180 - asc) / 3
    c2 = norm(asc + q2); c3 = norm(asc + 2 * q2)
  }
  const cusps = [asc, c2, c3, norm(mc + 180), norm(c11 + 180), norm(c12 + 180), norm(asc + 180), norm(c2 + 180), norm(c3 + 180), mc, c11, c12]
  return { asc, mc, cusps, system }
}

// 行星落在第幾宮：從第 1 宮宮頭往後數
export function houseOf(lon: number, cusps: number[]): number {
  for (let i = 0; i < 12; i++) {
    const a = cusps[i]
    const b = cusps[(i + 1) % 12]
    if (norm(lon - a) < norm(b - a)) return i + 1
  }
  return 12
}

// 主要相位與容許度（日月放寬到 8°，其他 6°）
const ASPECTS: [AspectKind, number][] = [['合', 0], ['六分', 60], ['四分', 90], ['三分', 120], ['對分', 180]]

export function natalChart(b: BirthInput): NatalChart {
  const timeKnown = b.timeKnown !== false
  const utc = localToUtc(timeKnown ? b : { ...b, hh: 12, mm: 0 })
  const h = houses(utc, b.lat, b.lon)
  const before = new Date(utc.getTime() - 3600000)
  const planets: PlanetPos[] = PLANETS.map(([id, name, body]) => {
    const lon = planetLon(body, utc)
    // 逆行：一小時前的黃經比現在大
    const retro = id !== 'sun' && id !== 'moon' && norm(lon - planetLon(body, before)) > 180
    return { id, name, ...position(lon), house: timeKnown ? houseOf(lon, h.cusps) : null, retro }
  })
  const points: { id: Aspect['a']; lon: number; lum: boolean }[] = [
    ...planets.map((p) => ({ id: p.id, lon: p.lon, lum: p.id === 'sun' || p.id === 'moon' })),
    ...(timeKnown ? [{ id: 'asc' as const, lon: h.asc, lum: false }, { id: 'mc' as const, lon: h.mc, lum: false }] : []),
  ]
  const aspects: Aspect[] = []
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const p = points[i], q = points[j]
      if (p.id === 'asc' && q.id === 'mc') continue
      const sep = Math.min(norm(p.lon - q.lon), norm(q.lon - p.lon))
      const limit = p.lum || q.lum ? 8 : 6
      for (const [kind, angle] of ASPECTS) {
        const orb = Math.abs(sep - angle)
        if (orb <= limit) aspects.push({ a: p.id, b: q.id, kind, orb: Math.round(orb * 10) / 10 })
      }
    }
  }
  const moonRange: NatalChart['moonRange'] = timeKnown
    ? null
    : [position(planetLon('Moon', localToUtc({ ...b, hh: 0, mm: 0 }))), position(planetLon('Moon', new Date(localToUtc({ ...b, d: b.d + 1, hh: 0, mm: 0 }).getTime() - 1)))]
  const signRange: NatalChart['signRange'] = {}
  if (!timeKnown) {
    const t0 = localToUtc({ ...b, hh: 0, mm: 0 })
    const t1 = new Date(localToUtc({ ...b, d: b.d + 1, hh: 0, mm: 0 }).getTime() - 1) // 當天最後一刻
    for (const [id, , body] of PLANETS.slice(0, 5)) {
      const r: [Position, Position] = [position(planetLon(body, t0)), position(planetLon(body, t1))]
      if (r[0].sign !== r[1].sign) signRange[id as keyof NatalChart['signRange']] = r
    }
  }
  return {
    utc, planets, timeKnown, aspects, moonRange, signRange,
    asc: timeKnown ? position(h.asc) : null,
    mc: timeKnown ? position(h.mc) : null,
    cusps: timeKnown ? h.cusps : null,
    houseSystem: timeKnown ? h.system : null,
  }
}
