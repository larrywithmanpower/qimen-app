// 本命星盤：輸入生日、時間、出生地 → 星盤圖＋解說。不叫 AI，解說來自知識卡，每段附盤面依據
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import '../ziwei/ui/ziwei.css'
import './astro.css'
import { setRealm } from '../ui/fx'
import DatePicker from '../ui/DatePicker'
import ChartWheel from './ChartWheel'
import { PLANET_GLYPH } from './wheel'
import { SIGNS, type NatalChart, type PlanetPos } from './engine'
import { SIGN_IDS } from './daily'
import { CITIES, cityById } from './cities'
import { natalReading, degText } from './reading'
import { chartOf } from './storage'
import { choosePerson, clearPerson, loadPerson, natalBirthOf, updatePerson, type NatalBirth, type Person, type PersonStore } from '../storage/birth'
import { BirthCarried, BirthChooser, OtherBirths } from '../ui/BirthKit'
import { TIMES, timeIndexOf } from '../storage/times'

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const validDate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return y >= 1900 && dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d && s <= todayIso()
}
const validTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)

// 網址帶參數（測試用）：?d=1975-07-01&t=12:00&c=taipei，t 可為 unknown
function birthFromParams(p: URLSearchParams): NatalBirth | null {
  const d = p.get('d'), t = p.get('t'), c = p.get('c')
  if (!d || !validDate(d) || !c || !cityById(c)) return null
  if (t === 'unknown') return { date: d, time: null, cityId: c }
  return t && validTime(t) ? { date: d, time: t, cityId: c } : null
}

// 不知道出生時間、剛好那天換星座 → 兩個都寫；月亮不知道時間不寫度數（一天走 13°）
function signText(c: NatalChart, p: PlanetPos) {
  const r = c.signRange[p.id as keyof NatalChart['signRange']]
  return r ? `${r[0].sign}／${r[1].sign}` : `${p.sign}座`
}
function posText(c: NatalChart, p: PlanetPos) {
  const r = c.signRange[p.id as keyof NatalChart['signRange']]
  if (r) return `${r[0].sign}座或${r[1].sign}座（看出生時間）`
  if (p.id === 'moon' && !c.timeKnown && c.moonRange) return `${p.sign}座 ${c.moonRange[0].deg}°～${c.moonRange[1].deg}°`
  return degText(p)
}

export default function AstroPage({ params }: { params: URLSearchParams }) {
  const [birth, setBirth] = useState<NatalBirth | null>(() => birthFromParams(params))
  const [loaded, setLoaded] = useState(birth !== null)
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [unknown, setUnknown] = useState(false)
  const [cityId, setCityId] = useState('taipei')
  // 八字、紫微填過的生辰：有值時表單只問缺的欄位
  const [carried, setCarried] = useState<Person | null>(null)
  const [choosing, setChoosing] = useState<Person[] | null>(null)
  // 舊版存過、跟目前這份不同的生辰
  const [others, setOthers] = useState<Person[]>([])

  useEffect(() => { setRealm('west') }, [])
  // 共用的生辰 → 齊了就排盤，缺欄位就只問缺的
  const open = (s: PersonStore) => {
    const p = s.current
    setChoosing(null)
    setOthers(s.others)
    const b = p && natalBirthOf(p)
    if (b && cityById(b.cityId)) { setCarried(null); setBirth(b); return }
    setBirth(null)
    setCarried(p)
    if (!p) return
    setDate(p.date)
    setTime(p.clock && p.clock !== 'unknown' ? p.clock : '')
    setUnknown(p.clock === 'unknown')
    if (p.cityId && cityById(p.cityId)) setCityId(p.cityId)
  }
  useEffect(() => {
    if (loaded) return
    let alive = true
    loadPerson().then((s) => {
      if (!alive) return
      if (s.undecided && s.current) setChoosing([s.current, ...s.others])
      else open(s)
      setLoaded(true)
    })
    return () => { alive = false }
  }, [loaded])

  const canMake = validDate(date) && (unknown || validTime(time)) && !!cityById(cityId)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!canMake) return
    const b: NatalBirth = { date, time: unknown ? null : time, cityId }
    setBirth(b)
    void updatePerson({ date, clock: b.time ?? 'unknown', cityId })
  }
  const reset = () => {
    if (birth) { setDate(birth.date); setTime(birth.time ?? ''); setUnknown(birth.time === null); setCityId(birth.cityId) }
    setCarried(null)
    setBirth(null)
  }
  const remove = () => { void clearPerson(); setBirth(null); setCarried(null); setOthers([]); setDate(''); setTime(''); setUnknown(false); setCityId('taipei') }

  if (!loaded) return <section className="ml-view ml-natal" data-testid="ml-astro" data-phase="loading" />

  const swap = async (p: Person) => open(await choosePerson(p))
  if (choosing) {
    return <section className="ml-view ml-natal" data-testid="ml-astro" data-phase="choose"><BirthChooser people={choosing} onPick={swap} /></section>
  }

  // 先前填的時辰（只有時辰、沒有幾點幾分）：星盤要準到分，拿來提示
  const hourKnown = carried && carried.clock === null && typeof carried.timeIndex === 'number' ? carried.timeIndex : null
  const askTime = !carried || carried.clock === null
  if (!birth) {
    return (
      <section className="ml-view ml-natal" data-testid="ml-astro" data-phase="form">
        <form className="ml-zform" data-testid="ml-astro-form" onSubmit={submit}>
          <div className="ml-zhead">
            <span className="ml-tarot-sub">Natal Chart</span>
            <h1 className="ml-tarot-question">本命星盤</h1>
            <p className="ml-z-hint">照你出生那一刻的真實行星位置排盤。時間越準，上升星座和宮位越準。</p>
          </div>
          {carried && <BirthCarried person={carried} need={`再填${askTime ? '幾點幾分和' : ''}出生地就能排。`} onEdit={() => setCarried(null)} />}
          {!carried && <div className="ml-field">
            <span className="ml-field-k">出生日期（西曆）</span>
            <DatePicker testid="ml-astro-date" min="1900-01-01" max={todayIso()} value={date} onChange={setDate} />
          </div>}
          {askTime && <div className="ml-field">
            <label className="ml-field-k" htmlFor="ml-astro-time">出生時間（出生證明上的時間）</label>
            <input id="ml-astro-time" type="time" data-testid="ml-astro-time" value={time} disabled={unknown} onChange={(e) => setTime(e.target.value)} />
            <label className="ml-astro-check">
              <input type="checkbox" data-testid="ml-astro-unknown" checked={unknown} onChange={(e) => setUnknown(e.target.checked)} />
              不知道出生時間
            </label>
            {hourKnown !== null && (
              <p className="ml-z-hint" data-testid="ml-astro-prefill">
                {`先前填的是${TIMES[hourKnown][0]}時（${TIMES[hourKnown][1]} 點），星盤要準到幾點幾分；只記得時辰就勾「不知道出生時間」，時辰會保留。`}
                {!unknown && validTime(time) && timeIndexOf(time) !== hourKnown && ` 你現在填的 ${time} 是${TIMES[timeIndexOf(time)][0]}時，排盤後八字和紫微也會一起改成${TIMES[timeIndexOf(time)][0]}時。`}
              </p>
            )}
            <p className="ml-z-hint">台灣 1945～1979 年間有幾年夏天實施夏令時間，照出生證明填就好，系統會自動換算。</p>
          </div>}
          <div className="ml-field">
            <label className="ml-field-k" htmlFor="ml-astro-city">出生地</label>
            <select id="ml-astro-city" className="ml-astro-select" data-testid="ml-astro-city" value={cityId} onChange={(e) => setCityId(e.target.value)}>
              {(['台灣', '海外'] as const).map((g) => (
                <optgroup key={g} label={g}>
                  {CITIES.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </optgroup>
              ))}
            </select>
            <p className="ml-z-hint">清單裡沒有的地方，選最近的城市；同一縣市內差距很小。</p>
          </div>
          <p className="ml-privacy" data-testid="ml-astro-privacy">出生資料只存在這台裝置，不會上傳</p>
          <div className="ml-zactions">
            <button type="submit" className="ml-zcta" data-testid="ml-astro-make" disabled={!canMake}>排星盤</button>
          </div>
        </form>
      </section>
    )
  }
  return <ChartView birth={birth} onEdit={reset} onRemove={remove} others={others} onSwap={swap} />
}

function ChartView({ birth, onEdit, onRemove, others, onSwap }: { birth: NatalBirth; onEdit: () => void; onRemove: () => void; others: Person[]; onSwap: (p: Person) => void }) {
  const chart = useMemo(() => chartOf(birth), [birth])
  const sections = useMemo(() => natalReading(chart), [chart])
  const city = cityById(birth.cityId)!
  const [y, m, d] = birth.date.split('-').map(Number)
  const by = Object.fromEntries(chart.planets.map((p) => [p.id, p]))
  return (
    <section className="ml-view ml-natal" data-testid="ml-astro" data-phase="chart">
      <div className="ml-zhead">
        <span className="ml-tarot-sub">Natal Chart</span>
        <h1 className="ml-tarot-question">你的本命星盤</h1>
        <p className="ml-z-hint" data-testid="ml-astro-who">{`${y} 年 ${m} 月 ${d} 日\u3000${birth.time ?? '不知道時間'}\u3000${city.name}`}</p>
      </div>

      <div className="ml-astro-big" data-testid="ml-astro-big3">
        <div><span>太陽</span><b>{signText(chart, by.sun)}</b></div>
        <div><span>月亮</span><b>{signText(chart, by.moon)}</b></div>
        <div><span>上升</span><b data-testid="ml-astro-asc">{chart.asc ? `${chart.asc.sign}座` : '要出生時間'}</b></div>
      </div>

      <div className="ml-astro-board">
        <div className="ml-astro-wheelbox"><ChartWheel chart={chart} /></div>
        <table className="ml-astro-table" data-testid="ml-astro-table">
          <thead><tr><th scope="col">星體</th><th scope="col">位置</th>{chart.timeKnown && <th scope="col">宮位</th>}</tr></thead>
          <tbody>
            {chart.planets.map((p) => (
              <tr key={p.id} data-testid={`ml-astro-row-${p.id}`}>
                <th scope="row"><span className="ml-astro-glyph" aria-hidden="true">{PLANET_GLYPH[p.id]}{'︎'}</span>{p.name}</th>
                <td>{posText(chart, p)}{p.retro && <span className="ml-astro-retro">逆行</span>}</td>
                {chart.timeKnown && <td>第 {p.house} 宮</td>}
              </tr>
            ))}
            {chart.asc && <tr data-testid="ml-astro-row-asc"><th scope="row">上升</th><td>{degText(chart.asc)}</td><td /></tr>}
            {chart.mc && <tr data-testid="ml-astro-row-mc"><th scope="row">天頂</th><td>{degText(chart.mc)}</td><td /></tr>}
          </tbody>
        </table>
      </div>
      <p className="ml-note ml-astro-method" data-testid="ml-astro-method">
        {chart.timeKnown ? `分宮：${chart.houseSystem === 'Placidus' ? 'Placidus（最常用）' : 'Porphyry（高緯度 Placidus 無解時改用）'}\u3000·\u3000` : '不知道出生時間：用當天中午排，不顯示上升和宮位\u3000·\u3000'}
        行星位置依天文星曆計算，跟專業星盤網站誤差在 1 分以內
      </p>

      {sections.map((s) => (
        <div className="ml-astro-sec" key={s.key} data-testid={`ml-astro-sec-${s.key}`}>
          <h2 className="ml-astro-h">{s.title}</h2>
          {s.items.map((it) => (
            <article className="ml-astro-item" key={it.key} data-testid="ml-astro-item">
              <h3>{it.title}</h3>
              <p>{it.text}</p>
              <span className="ml-basis" data-testid="ml-astro-basis">依據：{it.basis}</span>
            </article>
          ))}
        </div>
      ))}

      <p className="ml-note">解說依西洋占星現代派通用解釋白話整理，僅供參考。</p>
      <div className="ml-zactions">
        <button type="button" className="ml-ghost" data-testid="ml-astro-edit" onClick={onEdit}>改出生資料</button>
        <button type="button" className="ml-ghost" data-testid="ml-astro-remove" onClick={onRemove}>清除這台裝置上的生辰</button>
        <OtherBirths others={others} onPick={onSwap} />
        {(chart.signRange.sun ? chart.signRange.sun.map((r) => r.sign) : [by.sun.sign]).map((sg) => (
          <a key={sg} className="ml-ghost" href={`#/horoscope?sign=${SIGN_IDS[SIGNS.indexOf(sg)]}`} data-testid="ml-astro-today">看{sg}座今天的運勢</a>
        ))}
      </div>
    </section>
  )
}
