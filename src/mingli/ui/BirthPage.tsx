// 填生日：全站一份，八字、紫微、星盤都用；邊填邊排四柱。只存在這台裝置，不送任何網路請求
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import './birthPage.css'
import { CITIES } from '../astro/cities'
import { buildBazi, ELEMENTS, elementOf } from '../bazi/engine'
import { isClock, updatePerson, type Person } from '../storage/birth'
import { TIMES, timeIndexOf } from '../storage/times'
import { useBirth, type BirthState } from '../storage/useBirth'
import type { Gender } from '../ziwei/engine'
import { ClearFailed, BirthChooser } from './BirthKit'
import { daysInMonth, formatDisplay, toIso } from './dateMath'
import { setRealm } from './fx'
import { IMAGES, bgOf } from './images'
import { LUNAR_MONTHS, leapMonthOf, lunarDayText, lunarDays, lunarMonthText, lunarToSolar, solarToLunar } from './lunarDate'
import { goTo } from './route'

type Cal = 'solar' | 'lunar'
type TimeMode = 'clock' | 'hour' | 'unknown'
interface Ymd { y: number | null; m: number | null; d: number | null; leap: boolean }

const MIN_YEAR = 1900
const EMPTY: Ymd = { y: null, m: null, d: null, leap: false }
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i)
const WX = { 木: 'wood', 火: 'fire', 土: 'earth', 金: 'metal', 水: 'water' } as const
const PILLARS = ['時', '日', '月', '年'] as const // 照稿由左到右：時日月年

// 「0830」「8:30」都收，整理成 HH:MM 的樣子；不完整就原樣留著讓人繼續打
function tidyClock(raw: string): string {
  const s = raw.replace(/：/g, ':').replace(/[^\d:]/g, '')
  if (s.includes(':')) {
    const [h, m = ''] = s.split(':')
    return `${m.length >= 2 ? h.padStart(2, '0').slice(-2) : h.slice(0, 2)}:${m.slice(0, 2)}`
  }
  return s.length >= 3 ? `${s.slice(0, 2)}:${s.slice(2, 4)}` : s
}

interface FormProps {
  person: Person | null // 已經有的生辰：帶進來改
  need?: string // 這一頁還差哪些欄位
  preview?: boolean // 全部填好時排出四柱給人看（只有八字分頁和單獨的填生日頁）
  onSaved: (p: Person) => void
  onCancel?: () => void
  onClear?: () => void
  clearFailed?: boolean
}

export function BirthForm({ person, need, preview = false, onSaved, onCancel, onClear, clearFailed = false }: FormProps) {
  const now = new Date()
  const today = toIso(now.getFullYear(), now.getMonth() + 1, now.getDate())
  const [cal, setCal] = useState<Cal>('solar')
  const [ymd, setYmd] = useState<Ymd>(() => {
    if (!person) return EMPTY
    const [y, m, d] = person.date.split('-').map(Number)
    return { y, m, d, leap: false }
  })
  const [mode, setMode] = useState<TimeMode>(() =>
    !person || isClock(person.clock) || person.timeIndex === null ? 'clock' : person.timeIndex === 'unknown' ? 'unknown' : 'hour')
  const [clock, setClock] = useState(isClock(person?.clock) ? person!.clock! : '')
  const [hour, setHour] = useState<number | null>(typeof person?.timeIndex === 'number' ? person.timeIndex : null)
  const [gender, setGender] = useState<Gender | null>(person?.gender ?? null)
  const [cityId, setCityId] = useState(person?.cityId ?? 'taipei')

  useEffect(() => { setRealm('east') }, [])

  const { y, m, d } = ymd
  const leap = cal === 'lunar' && y !== null ? leapMonthOf(y) : 0
  const canLeap = leap > 0 && leap === m // 那年那月真的有閏月才問
  const isLeap = canLeap && ymd.leap
  const date = useMemo(() => {
    if (y === null || m === null || d === null) return null
    const iso = cal === 'solar' ? (d <= daysInMonth(y, m) ? toIso(y, m, d) : null) : lunarToSolar({ y, m, d, leap: isLeap })
    return iso && iso >= `${MIN_YEAR}-01-01` && iso <= today ? iso : null
  }, [cal, y, m, d, isLeap, today])

  // 換月份或年份後原本的日子不存在（例如 2/30、小月的三十）就請人重選，不自動改成別天
  const change = (patch: Partial<Ymd>) => {
    const n = { ...ymd, ...patch }
    if (n.y !== null && n.m !== null && n.d !== null) {
      const leapNow = cal === 'lunar' && n.leap && leapMonthOf(n.y) === n.m
      const max = cal === 'solar' ? daysInMonth(n.y, n.m) : lunarDays(n.y, n.m, leapNow)
      if (n.d > max) n.d = null
    }
    setYmd(n)
  }
  const switchCal = (next: Cal) => {
    if (next === cal) return
    if (!date) setYmd(EMPTY)
    else if (next === 'lunar') setYmd(solarToLunar(date))
    else {
      const [sy, sm, sd] = date.split('-').map(Number)
      setYmd({ y: sy, m: sm, d: sd, leap: false })
    }
    setCal(next)
  }

  const clockOk = isClock(clock)
  const timeIndex = mode === 'clock' ? (clockOk ? timeIndexOf(clock) : null) : mode === 'hour' ? hour : null
  const timeOk = mode === 'unknown' || timeIndex !== null
  const canSave = date !== null && timeOk && gender !== null

  // 跟「看我的命盤」可以按的條件一樣：日期、時間、性別都好了才排
  const chart = useMemo(
    () => (preview && canSave ? buildBazi({ date, gender, time: mode === 'clock' ? clock : null, timeIndex }) : null),
    [preview, canSave, date, gender, mode, clock, timeIndex],
  )

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    // 只知道時辰＝幾點幾分不知道，星盤就不再問一次
    const time: Partial<Person> = mode === 'clock' ? { clock } : mode === 'hour' ? { clock: 'unknown', timeIndex: hour } : { timeIndex: 'unknown' }
    onSaved(await updatePerson({ date, gender, cityId, ...time }))
  }

  const lunar = date && cal === 'solar' ? solarToLunar(date) : null
  const maxDay = y === null || m === null ? (cal === 'solar' ? 31 : 30) : cal === 'solar' ? daysInMonth(y, m) : lunarDays(y, m, isLeap)
  const num = (v: string) => (v ? Number(v) : null)
  const select = (testid: string, label: string, value: number | null, list: number[], text: (n: number) => string, onPick: (n: number | null) => void) => (
    <select className="ml-bi-box" data-testid={testid} aria-label={label} value={value ?? ''} data-empty={value === null || undefined} onChange={(e) => onPick(num(e.target.value))}>
      <option value="">{label}</option>
      {list.map((n) => <option key={n} value={n}>{text(n)}</option>)}
    </select>
  )
  const seg = <T extends string>(label: string, now: T | null, list: [T, string, string?][], testid: (v: T) => string, onPick: (v: T) => void) => (
    <div className="ml-v-sg" role="group" aria-label={label}>
      {list.map(([v, text, short]) => (
        <button key={v} type="button" data-testid={testid(v)} aria-pressed={now === v} aria-label={short ? text : undefined} onClick={() => onPick(v)}>
          {short ? <><span className="ml-bi-wide">{text}</span><span className="ml-bi-short">{short}</span></> : text}
        </button>
      ))}
    </div>
  )

  return (
    <form className="ml-v ml-bi" data-testid="ml-birth-form" data-date={date ?? ''} onSubmit={submit}>
      <div className="ml-bi-bg" style={bgOf(IMAGES.birthBg)} aria-hidden="true" />
      <div className="ml-bi-l">
        <h1 className="ml-v-h1 ml-bi-h1">你是哪一刻<br />出生的？</h1>
        <p className="ml-bi-lead">填一次就好，八字、紫微、星盤都用這一份。</p>
        {need && <p className="ml-bi-need" data-testid="ml-prefill-note">已帶入你填過的生辰，{need}</p>}

        <div className="ml-bi-f ml-bi-f-date">
          <b>出生日期</b>
          <div className="ml-bi-cal">{seg('國曆或農曆', cal, [['solar', '國曆'], ['lunar', '農曆']], (v) => `ml-birth-cal-${v}`, switchCal)}</div>
          <div className="ml-bi-dt">
            {select('ml-birth-y', '年', y, range(cal === 'solar' ? MIN_YEAR : MIN_YEAR - 1, now.getFullYear()).reverse(), (n) => `${n} 年`, (v) => change({ y: v }))}
            {select('ml-birth-m', '月', m, range(1, 12), (n) => (cal === 'solar' ? `${n} 月` : LUNAR_MONTHS[n - 1]), (v) => change({ m: v, leap: false }))}
            {select('ml-birth-d', '日', d, range(1, maxDay), (n) => (cal === 'solar' ? `${n} 日` : lunarDayText(n)), (v) => change({ d: v }))}
          </div>
          {canLeap && (
            <label className="ml-bi-leap">
              <input type="checkbox" data-testid="ml-birth-leap" checked={ymd.leap} onChange={(e) => change({ leap: e.target.checked })} />
              是閏{LUNAR_MONTHS[leap - 1]}
            </label>
          )}
          {canLeap && <p className="ml-bi-mu">{y} 年有兩個{LUNAR_MONTHS[leap - 1]}，第二個才要勾。</p>}
          {lunar && <p className="ml-bi-mu" data-testid="ml-birth-lunar">農曆是{lunarMonthText(lunar.m, lunar.leap)}{lunarDayText(lunar.d)}，{lunar.ganzhi}年</p>}
          {cal === 'lunar' && date && <p className="ml-bi-mu" data-testid="ml-birth-solar">換成國曆是 {formatDisplay(date)}</p>}
          {y !== null && m !== null && d !== null && !date && <p className="ml-bi-bad" role="status">這一天還沒到，或超出能排的範圍（1900 年起）。</p>}
        </div>

        <div className="ml-bi-f ml-bi-f-time">
          <b>出生時間</b>
          {seg('出生時間知道多少', mode, [['clock', '知道幾點幾分', '幾點幾分'], ['hour', '只知道時辰', '只知時辰'], ['unknown', '不知道']], (v) => `ml-birth-mode-${v}`, setMode)}
          {mode === 'clock' && (
            <div className="ml-bi-tm">
              <input
                className="ml-bi-box" data-testid="ml-birth-clock" inputMode="numeric" autoComplete="off" aria-label="幾點幾分，24 小時制" placeholder="08:30" maxLength={5}
                value={clock} onChange={(e) => setClock(tidyClock(e.target.value))}
              />
              <p className="ml-bi-mu">{clockOk ? `24 小時制，這是${TIMES[timeIndexOf(clock)][0]}時` : clock.length === 5 ? '請填 00:00 到 23:59' : '24 小時制，下午 3 點填 15:00'}</p>
            </div>
          )}
          {mode === 'hour' && (
            <div className="ml-bi-hours">
              {TIMES.map(([name, span], i) => (
                <button key={name} type="button" data-testid={`ml-time-${i}`} aria-pressed={hour === i} onClick={() => setHour(i)}>
                  <b>{name}</b><span>{span} 點</span>
                </button>
              ))}
            </div>
          )}
          {mode === 'unknown' && <p className="ml-bi-mu">沒關係，八字先排三柱，紫微會把每個時辰的盤列出來讓你挑，星盤不寫上升。</p>}
        </div>

        <div className="ml-bi-f">
          <b>性別</b>
          {seg('性別', gender, [['女', '女'], ['男', '男']], (v) => `ml-gender-${v}`, setGender)}
          <p className="ml-bi-mu">排大運的方向要用到</p>
        </div>
        <div className="ml-bi-f">
          <b>出生地</b>
          <select className="ml-bi-box ml-bi-city" data-testid="ml-birth-city" aria-label="出生地" value={cityId} onChange={(e) => setCityId(e.target.value)}>
            {(['台灣', '海外'] as const).map((g) => (
              <optgroup key={g} label={g}>
                {CITIES.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            ))}
          </select>
          <p className="ml-bi-mu">只有星盤要用，海外城市也能選</p>
        </div>
        <div className="ml-bi-go">
          <button type="submit" className="ml-v-btn" data-testid="ml-make-chart" disabled={!canSave}>看我的命盤</button>
          <p className="ml-bi-mu" data-testid="ml-privacy-line">生辰只存在這台裝置，不會上傳。<br />隨時可以改，也可以刪掉。</p>
        </div>
        {(onCancel || onClear) && (
          <div className="ml-bi-sub">
            {onCancel && <button type="button" className="ml-v-ol" data-testid="ml-birth-cancel" onClick={onCancel}>先不改，回命盤</button>}
            {onClear && <button type="button" className="ml-v-ol" data-testid="ml-birth-clear" onClick={onClear}>刪除生日</button>}
            <ClearFailed state={{ clearFailed }} />
          </div>
        )}
      </div>

      {chart && (
        <div className="ml-bi-pv" data-testid="ml-birth-preview" role="status">
          <div className="ml-bi-pl">
            {PILLARS.map((k) => {
              const p = chart.pillars.find((x) => x.key === k)
              return (
                <div key={k} data-testid="ml-birth-pillar" data-gz={p ? p.stem + p.branch : ''}>
                  <small>{k}柱</small>
                  {p ? [p.stem, p.branch].map((c, i) => <b key={i} data-wx={WX[elementOf(c)]}>{c}</b>) : <><b data-off="">·</b><b data-off="">·</b></>}
                </div>
              )
            })}
          </div>
          <p>{chart.pillars.length === 4 ? '這就是你的八字。' : '不知道時辰，先排三柱。'}<span className="ml-bi-wx">{ELEMENTS.map((e) => <span key={e} data-wx={WX[e]}>{e}</span>)}</span></p>
        </div>
      )}
    </form>
  )
}

// 三種命盤頁共用：還沒有生辰（或舊版兩份要選）時放這個
export function BirthGate({ birth, need, preview }: { birth: BirthState; need?: (p: Person) => string; preview?: boolean }) {
  if (birth.phase === 'loading') return <section className="ml-v" data-phase="loading" />
  if (birth.phase === 'choose') return <section className="ml-v" data-phase="choose"><BirthChooser people={birth.others} onPick={birth.pick} /></section>
  const lack = birth.person && !birth.cancel ? need?.(birth.person) : undefined
  return <BirthForm key={JSON.stringify(birth.person)} person={birth.person} need={lack} preview={preview} onSaved={birth.saved} onCancel={birth.cancel} onClear={birth.person ? birth.clear : undefined} clearFailed={birth.clearFailed} />
}

// #/birth：單獨打開填生日；存好就去命盤
export default function BirthRoute() {
  const birth = useBirth(() => false, null)
  const back = birth.person ? () => goTo('/me') : undefined
  return <BirthGate preview birth={{ ...birth, cancel: back, saved: () => goTo('/me') }} />
}
