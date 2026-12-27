import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ELEMENTS, branchRelations, buildBazi, flowYearAt } from '../engine'
import type { BaziChart } from '../engine'

// 答案檔由 tests/oracle/bazi_oracle.py（sxtwl＋ephem＋另寫的口訣）產生，不可為了讓測試過而改
const dir = join(__dirname, '..', '..', '..', '..', 'tests', 'oracle')
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'))
interface Case { id: number; type: string; date: string; time: string | null; gender: '男' | '女'; note: string }
const cases: Case[] = read('bazi_cases.json')
const answers: Record<string, unknown> = read('bazi_answers.json')

// 引擎輸出 → 答案檔的格式，整包比對；不同的格子 vitest 會直接指出來
const shape = (c: BaziChart) => ({
  四柱: Object.fromEntries(c.pillars.map((p) => [p.key, {
    干支: p.stem + p.branch, 十神: p.god, 藏干: p.hidden.map((h) => h.stem), 副星: p.hidden.map((h) => h.god), 長生: p.stage, 納音: p.nayin,
    神煞: [...p.stars].sort(), 刑沖合害: [...p.relations].sort(),
  }])),
  空亡: c.voids.join(''),
  五行: c.elements,
  大運: {
    方向: c.forward ? '順行' : '逆行',
    起運: [c.startOffset.years, c.startOffset.months, c.startOffset.days],
    步: c.luck.map((s) => ({ 干支: s.stem + s.branch, 干十神: s.stemGod, 支十神: s.branchGod, 起始年: s.year, 虛歲: s.age, 流年: s.years.map((y) => y.stem + y.branch) })),
  },
})
const at = (date: string, time: string | null, gender: '男' | '女' = '女', timeIndex: number | null = null) => buildBazi({ date, time, timeIndex, gender })
const names = (c: BaziChart) => c.pillars.map((p) => p.stem + p.branch).join(' ')

describe('30 個生辰對答案檔', () => {
  it('答案檔有 30 案', () => { expect(cases).toHaveLength(30) })
  for (const c of cases) {
    it(`${c.id} ${c.type}：${c.date} ${c.time ?? '不知時辰'} ${c.gender}`, () => {
      expect(shape(at(c.date, c.time, c.gender))).toEqual(answers[c.id])
    })
  }
})

describe('設計稿範例（女，1990-05-15 08:30）：稿上看得到的每一格', () => {
  const c = at('1990-05-15', '08:30')
  const row = (f: (p: BaziChart['pillars'][number]) => unknown) => c.pillars.map(f)
  it('命盤表下半：納音、神煞、刑沖合害、空亡、五行', () => {
    expect(row((p) => p.nayin)).toEqual(['路旁土', '白蠟金', '白蠟金', '白蠟金'])
    expect(row((p) => p.stars.join('　'))).toEqual(['', '', '魁罡　華蓋', '華蓋'])
    expect(row((p) => p.relations.join(''))).toEqual(['', '', '辰辰自刑', '辰辰自刑'])
    expect(c.voids).toEqual(['申', '酉'])
    expect(c.elements).toEqual({ 金: 5, 土: 4, 火: 2, 木: 2, 水: 2 })
  })
  it('大運 9 步、丁丑大運 10 個流年', () => {
    expect(c.luck.map((s) => `${s.age} ${s.stem}${s.branch} ${s.stemGod} ${s.branchGod} ${s.year}`)).toEqual([
      '4 庚辰 比肩 偏印 1993', '14 己卯 正印 正財 2003', '24 戊寅 偏印 偏財 2013', '34 丁丑 正官 正印 2023', '44 丙子 七殺 傷官 2033',
      '54 乙亥 正財 食神 2043', '64 甲戌 偏財 偏印 2053', '74 癸酉 傷官 劫財 2063', '84 壬申 食神 比肩 2073',
    ])
    expect(c.luck[3].years.map((s) => `${s.year} ${s.stem}${s.branch} ${s.stemGod} ${s.branchGod}`)).toEqual([
      '2023 癸卯 傷官 正財', '2024 甲辰 偏財 偏印', '2025 乙巳 正財 七殺', '2026 丙午 七殺 正官', '2027 丁未 正官 正印',
      '2028 戊申 偏印 比肩', '2029 己酉 正印 劫財', '2030 庚戌 比肩 偏印', '2031 辛亥 劫財 食神', '2032 壬子 食神 傷官',
    ])
  })
  it('農曆與換月的節', () => {
    expect(c.lunarText).toBe('農曆四月廿一')
    expect(c.monthJie).toBe('立夏')
  })
})

describe('不知道幾點幾分、不知道時辰', () => {
  it('13 個時辰都跟那個時辰裡任一時刻同一張盤（那天沒有節氣交接）', () => {
    const clocks = ['00:20', '01:20', '04:40', '06:59', '08:30', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00', '23:30']
    clocks.forEach((t, i) => expect(names(at('1990-05-15', null, '女', i)), t).toBe(names(at('1990-05-15', t))))
  })
  it('不知道時辰只排三柱，並說明起運受影響', () => {
    const c = at('1990-05-15', null)
    expect(names(c)).toBe('庚午 辛巳 庚辰')
    expect(ELEMENTS.reduce((n, e) => n + c.elements[e], 0)).toBe(11)
    expect(c.warnings.join('')).toContain('不猜時柱')
    expect(c.warnings.join('')).toContain('起運的年份不受影響')
  })
  it('起運可能跨年時寫出兩個年份', () => {
    // 1990-05-14 頭尾算出的起運年不同
    const c = at('1990-05-14', null)
    const y = [at('1990-05-14', '00:00'), at('1990-05-14', '23:59')].map((x) => x.luck[0].year)
    expect(y[0], '這天頭尾要跨年，不然沒測到').not.toBe(y[1])
    expect(c.warnings.join('')).toContain(`${Math.min(...y)} 或 ${Math.max(...y)} 年`)
  })
  it('節氣換月當天：不知道時間或只知道時辰都要提醒需要確切時間，別的時辰不提醒', () => {
    // 1990-05-06 立夏 02:35（丑時）
    expect(at('1990-05-06', null).warnings.join('')).toMatch(/立夏換月（02:35）.*要確切的出生時間/)
    expect(at('1990-05-06', null, '女', 1).warnings.join('')).toMatch(/時辰裡.*立夏換月/)
    expect(at('1990-05-06', null, '女', 5).warnings.join('')).not.toContain('立夏')
    expect(at('1990-02-04', null).warnings.join('')).toContain('年柱、月柱和大運')
  })
})

describe('10 分鐘內的提醒', () => {
  const w = (d: string, t: string) => at(d, t).warnings
  it('時辰交界：差 10 分鐘以內提醒，11 分鐘不提醒，半夜 0 點不是交界', () => {
    expect(w('1990-05-15', '08:50').join('')).toContain('離 9 點換時辰')
    expect(w('1990-05-15', '09:10').join('')).toContain('離 9 點換時辰')
    expect(w('1990-05-15', '08:49')).toEqual([])
    expect(w('1990-05-15', '09:11')).toEqual([])
    expect(w('1990-05-15', '00:00')).toEqual([])
    expect(w('1990-05-15', '00:55').join('')).toContain('離 1 點換時辰')
  })
  it('23 點交界另外提醒日柱', () => {
    expect(w('1990-05-15', '22:55').join('')).toContain('日柱也會不同')
    expect(w('1990-05-15', '08:55').join('')).not.toContain('日柱')
  })
  it('節氣交界：1990 立春 10:14 前後', () => {
    expect(w('1990-02-04', '10:05').join('')).toContain('離立春（當天 10:14）')
    expect(w('1990-02-04', '10:23').join('')).toContain('離立春')
    expect(w('1990-02-04', '10:03')).toEqual([])
    expect(w('1990-02-04', '10:25')).toEqual([])
  })
  it('中氣不換月，不提醒（1990 雨水 02-19 06:14）', () => { expect(w('1990-02-19', '06:14')).toEqual([]) })
})

describe('節氣換月比到分鐘', () => {
  it('1990 立春 10:14：前一分鐘己巳年丁丑月、後一分鐘庚午年戊寅月', () => {
    expect(names(at('1990-02-04', '10:13'))).toMatch(/^己巳 丁丑/)
    expect(names(at('1990-02-04', '10:15'))).toMatch(/^庚午 戊寅/)
  })
})

describe('刑沖合害', () => {
  const rel = (s: string) => branchRelations([...s]).map(([n]) => n)
  it('六沖、六合、三合、六害、相刑每一組都認得', () => {
    for (const p of ['子午', '丑未', '寅申', '卯酉', '辰戌', '巳亥']) expect(rel(p)).toContain(`${p}沖`)
    for (const p of ['子丑', '寅亥', '卯戌', '辰酉', '巳申', '午未']) expect(rel(p)).toContain(`${p}合`)
    for (const p of ['申子辰', '亥卯未', '寅午戌', '巳酉丑']) expect(rel(p)).toContain(`${p}三合`)
    for (const p of ['子未', '丑午', '寅巳', '卯辰', '申亥', '酉戌']) expect(rel(p)).toContain(`${p}害`)
    for (const p of ['子卯', '寅巳', '巳申', '寅申', '丑戌', '戌未', '丑未']) expect(rel(p)).toContain(`${p}刑`)
    for (const b of '辰午酉亥') expect(rel(b + b)).toEqual([`${b}${b}自刑`])
    for (const b of '子丑寅卯巳未申戌') expect(rel(b + b)).toEqual([])
  })
  it('三刑到齊只寫一次三刑，不再拆成三對', () => {
    expect(rel('寅巳申').filter((x) => x.includes('刑'))).toEqual(['寅巳申三刑'])
    expect(rel('丑戌未').filter((x) => x.includes('刑'))).toEqual(['丑戌未三刑'])
  })
})

it('流年以立春換：2026-02-03 還是 2025，2026-02-05 起是 2026，2027-01-10 還是 2026', () => {
  expect(['2026-02-03', '2026-02-05', '2027-01-10'].map(flowYearAt)).toEqual([2025, 2026, 2026])
})

it('全部名稱都是繁體（1900～2026 每 17 天取一天）', () => {
  const simplified = /[财伤杀炉剑锋头涧驿蜡钗钏杨雳长灯临绝养闰腊惊蛰种]/
  for (let t = Date.UTC(1900, 1, 10); t < Date.UTC(2026, 11, 1); t += 17 * 86400e3) {
    const d = new Date(t).toISOString().slice(0, 10)
    expect(JSON.stringify(at(d, null, '男')), d).not.toMatch(simplified)
  }
})

// 換月說明「立夏後換巳月」：節名要跟月支對得上，連節氣交接那一分鐘前後都對
describe('換月的節名跟月支一致', () => {
  const JIE: Record<string, string> = { 寅: '立春', 卯: '驚蟄', 辰: '清明', 巳: '立夏', 午: '芒種', 未: '小暑', 申: '立秋', 酉: '白露', 戌: '寒露', 亥: '立冬', 子: '大雪', 丑: '小寒' }
  it('30 案', () => {
    for (const c of cases) {
      const b = buildBazi({ date: c.date, time: c.time, timeIndex: null, gender: c.gender })
      expect(b.monthJie, c.date).toBe(JIE[b.pillars[1].branch])
    }
  })
  it('連續 400 天，十二個節都出現', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 400; i++) {
      const date = new Date(Date.UTC(1990, 0, 1 + i)).toISOString().slice(0, 10)
      const b = buildBazi({ date, time: '12:00', timeIndex: null, gender: '男' })
      expect(b.monthJie, date).toBe(JIE[b.pillars[1].branch])
      seen.add(b.monthJie)
    }
    expect(seen.size).toBe(12)
  })
  it('1990 立春 10:14 前一分鐘是小寒、後一分鐘是立春', () => {
    const at = (time: string) => buildBazi({ date: '1990-02-04', time, timeIndex: null, gender: '男' }).monthJie
    expect([at('10:13'), at('10:15')]).toEqual(['小寒', '立春'])
  })
})

// 30 案不會剛好用到每一格，這裡把口訣表每一格都跑到：連續 400 天 × 12 時辰，逐柱比對，並確認每格都出現過
describe('神煞口訣每一格都對', () => {
  const NOBLE: Record<string, string> = { 甲: '丑未', 戊: '丑未', 庚: '丑未', 乙: '子申', 己: '子申', 丙: '亥酉', 丁: '亥酉', 壬: '卯巳', 癸: '卯巳', 辛: '寅午' }
  const SCHOLAR: Record<string, string> = { 甲: '巳', 乙: '午', 丙: '申', 丁: '酉', 戊: '申', 己: '酉', 庚: '亥', 辛: '子', 壬: '寅', 癸: '卯' }
  // [三合局, 驛馬, 桃花, 華蓋]
  const GROUPS = [['申子辰', '寅', '酉', '辰'], ['寅午戌', '申', '卯', '戌'], ['巳酉丑', '亥', '午', '丑'], ['亥卯未', '巳', '子', '未']]
  const group = (b: string) => GROUPS.find(([g]) => g.includes(b))!
  const charts = Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(1990, 2, 1 + i)).toISOString().slice(0, 10))
    .flatMap((date) => Array.from({ length: 12 }, (_, timeIndex) => buildBazi({ date, time: null, timeIndex, gender: '女' })))

  it.each(['天乙貴人', '文昌', '驛馬', '桃花', '華蓋'])('%s', (star) => {
    const seen = new Set<string>()
    let wrong = 0
    for (const { pillars } of charts) {
      const day = pillars[2].stem, bases = [pillars[0].branch, pillars[2].branch]
      for (const p of pillars) {
        const keys = star === '天乙貴人' ? (NOBLE[day].includes(p.branch) ? [day] : [])
          : star === '文昌' ? (SCHOLAR[day] === p.branch ? [day] : [])
            : bases.filter((b) => group(b)[{ 驛馬: 1, 桃花: 2, 華蓋: 3 }[star]!] === p.branch)
        keys.forEach((k) => seen.add(k + p.branch))
        if (p.stars.includes(star) !== keys.length > 0) wrong++
      }
    }
    expect(wrong).toBe(0)
    expect(seen.size).toBe(star === '天乙貴人' ? 20 : star === '文昌' ? 10 : 12)
  })
})
