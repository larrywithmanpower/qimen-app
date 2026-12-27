// 四柱八字：開頭一句結論 → 命盤表 → 怎麼判斷 → 大運流年 → 工作 → 感情 → AI 解讀
// 判斷與看得到的白話都用規則算（judge.ts、plain.ts），不叫 AI；只有按了最下面的按鈕才叫。生辰跟紫微、本命星盤共用一份
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { FormEvent, ReactNode, RefObject } from 'react'
import '../ziwei/ui/ziwei.css'
import './bazi.css'
import { prefersReduced, setRealm } from '../ui/fx'
import DatePicker from '../ui/DatePicker'
import { BirthCarried, BirthChooser, OtherBirths } from '../ui/BirthKit'
import { TIMES } from '../storage/times'
import { choosePerson, clearPerson, isClock, loadPerson, mergePerson, updatePerson, type Person, type PersonStore } from '../storage/birth'
import type { Gender } from '../ziwei/engine'
import { BRANCHES, ELEMENTS, STEMS, buildBazi, elementOf, flowYearAt, hiddenStems, tenGod, type BaziChart, type BaziInput, type FlowYear, type Pillar } from './engine'
import { STRENGTH_NOTE, plainOf, stepText, yearText, type Plain } from './plain'
import { GOD_WORDS, type Say } from './words'
import BaziAi from './BaziAi'

type Phase = 'loading' | 'choose' | 'form' | 'chart'
type TimeMode = 'clock' | 'hour' | 'unknown'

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

// 八字要：日期、性別，時間有幾點幾分或時辰其中一種（或說了不知道）
const ready = (p: Person | null): p is Person & { gender: Gender } => !!p && p.gender !== null && p.timeIndex !== null
const inputOf = (p: Person & { gender: Gender }): BaziInput => ({
  date: p.date, gender: p.gender,
  time: isClock(p.clock) ? p.clock : null,
  timeIndex: typeof p.timeIndex === 'number' ? p.timeIndex : null,
})

// 網址帶參數（測試用，不寫進儲存）：?d=1990-05-15&t=08:30&g=女，t 可為 0～12（時辰）或 unknown
function personFromParams(params: URLSearchParams): Person | null {
  const d = params.get('d'), t = params.get('t'), g = params.get('g')
  if (!d || !validDate(d) || (g !== '男' && g !== '女')) return null
  if (t === 'unknown') return mergePerson(null, { date: d, gender: g, timeIndex: 'unknown' })
  if (isClock(t)) return mergePerson(null, { date: d, gender: g, clock: t })
  const n = t ? Number(t) : NaN
  return Number.isInteger(n) && n >= 0 && n <= 12 ? mergePerson(null, { date: d, gender: g, timeIndex: n }) : null
}

const WX = { 木: 'wood', 火: 'fire', 土: 'earth', 金: 'metal', 水: 'water' } as const
// 干支字：照五行上色
const Char = ({ c }: { c: string }) => <span className="ml-bz-char" data-wx={WX[elementOf(c)]}>{c}</span>

function PillarTable({ chart }: { chart: BaziChart }) {
  const stack = (list: ReactNode[]) => (list.length ? list.map((x, i) => <span className="ml-bz-item" key={i}>{x}</span>) : '—')
  const rows: [string, ReactNode, (p: Pillar) => ReactNode][] = [
    ['god', '主星', (p) => p.god],
    ['stem', '天干', (p) => <Char c={p.stem} />],
    ['branch', '地支', (p) => <Char c={p.branch} />],
    ['hidden', <>藏干<br />副星</>, (p) => stack(p.hidden.map((h) => <><Char c={h.stem} /><span className="ml-bz-sub">{h.god}</span></>))],
    ['stage', '長生', (p) => p.stage],
    ['nayin', '納音', (p) => p.nayin],
    ['stars', '神煞', (p) => stack(p.stars)],
    ['relations', <>刑沖<br />合害</>, (p) => stack(p.relations)],
  ]
  const hit = chart.pillars.filter((p) => p.stars.includes('空亡')).map((p) => `${p.key}柱`)
  return (
    <div className="ml-bz-board">
      {/* 直式命盤由右往左讀：整張表設 rtl，年柱在最右；讀屏順序仍是年、月、日、時 */}
      <table className="ml-bz-table" dir="rtl" data-testid="ml-bz-table" data-cols={chart.pillars.length}>
        <thead>
          <tr>
            <th scope="col" aria-label="項目" />
            {chart.pillars.map((p) => <th key={p.key} scope="col" data-day={p.key === '日' || undefined}>{p.key}柱</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(([id, label, cell]) => (
            <tr key={id} data-row={id} data-testid={`ml-bz-row-${id}`}>
              <th scope="row">{label}</th>
              {chart.pillars.map((p) => <td key={p.key} data-pillar={p.key} data-day={p.key === '日' || undefined}>{cell(p)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ml-bz-marks">
      <p className="ml-bz-note" data-testid="ml-bz-void">
        空亡在{chart.voids.join('、')}，{hit.length ? `這張盤${hit.join('、')}碰到` : '這張盤沒有碰到'}。
      </p>
      <p className="ml-bz-note ml-bz-count" data-testid="ml-bz-elements">
        五行顏色與數量{ELEMENTS.map((e) => <span key={e} data-wx={WX[e]}>{e}{chart.elements[e]}</span>)}
      </p>
      </div>
      <Terms chart={chart} />
    </div>
  )
}

// 表格裡的詞第一次看到都有白話；預設收起來
function Terms({ chart }: { chart: BaziChart }) {
  const [open, setOpen] = useState(false)
  const gods = Object.keys(GOD_WORDS).filter((g) => chart.pillars.some((p) => p.god === g || p.hidden.some((h) => h.god === g)))
  const terms: [string, string][] = [
    ['日主', '日柱的天干，代表你自己'], ['主星、副星', '其他字跟你的關係，一共十種；下面是這張盤有的'],
    ...gods.map((g): [string, string] => [g, GOD_WORDS[g]]),
    ['藏干', '藏在地支裡的天干，第一個力量最大'], ['長生', '日主走到那個地支時，力量像人生的哪個階段'], ['納音', '兩個字合起來的五行別名，參考就好'],
    ['神煞', '古人給特定組合取的小名，參考就好'], ['刑沖合害', '地支之間的關係：合是互相牽動，沖、刑、害是步調不同'], ['空亡', '這十天裡沒輪到的兩個地支，力量比較輕'],
  ]
  return (
    <div className="ml-bz-terms" data-testid="ml-bz-terms">
      <button type="button" data-testid="ml-bz-terms-open" aria-expanded={open} onClick={() => setOpen(!open)}>表裡的詞是什麼意思</button>
      {open && <dl>{terms.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    </div>
  )
}

const Title = ({ lines }: { lines: Say['title'] }) => <>{lines[0]}<br />{lines[1]}</>
const Todo = ({ text }: { text: string }) => <p className="ml-bz-do"><b>可以這樣做</b>{text}</p>

// 五列：日主、強弱、格局、喜忌、五行；每列一句白話＋依據
function Judge({ plain }: { plain: Plain }) {
  return (
    <section className="ml-bz-judge" aria-label="這張盤怎麼判斷" data-testid="ml-bz-judge">
      <h2 className="ml-bz-h">這張盤怎麼判斷</h2>
      <table>
        <tbody>
          {plain.rows.map((r) => (
            <tr key={r.id} data-testid={`ml-bz-judge-${r.id}`}>
              <th scope="row">{r.label}{r.ref && <span className="ml-bz-ref">參考</span>}</th>
              <td className="ml-bz-val">{r.id === 'elements' ? r.value.split(' ').map((x) => <span key={x} data-wx={WX[x[0] as keyof typeof WX]}>{x}</span>) : r.value}</td>
              <td>{r.text}</td>
              <td className="ml-bz-why"><b>依據</b>{r.basis}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ml-bz-note" data-testid="ml-bz-school">{STRENGTH_NOTE}</p>
    </section>
  )
}

function Scene({ id, side, label, img, say }: { id: string; side: 'left' | 'right'; label: string; img: string; say: Say & { basis: string } }) {
  return (
    <section className="ml-bz-scene" data-side={side} data-id={id} aria-label={label} data-testid={`ml-bz-${id}`}>
      <div className="ml-bz-pic" aria-hidden="true"><img src={img} alt="" loading="lazy" /></div>
      <div className="ml-bz-scene-t">
        <p className="ml-bz-h3">{label}</p>
        <h2 className="ml-bz-h ml-bz-big"><Title lines={say.title} /></h2>
        <p className="ml-bz-body">{say.text}</p>
        <Todo text={say.todo} />
        <p className="ml-bz-ev"><b>依據</b>{say.basis}</p>
      </div>
    </section>
  )
}

const YearBody = ({ y }: { y: FlowYear }) => (
  <>
    <span className="ml-bz-gz"><Char c={y.stem} /><Char c={y.branch} /></span>
    <span>{y.stemGod}</span>
    <span>{y.branchGod}</span>
  </>
)

// 起運：0 的單位不寫（「3 年 0 個月」→「3 年」）；不到一個月才寫到天
const spanText = ({ years, months, days }: BaziChart['startOffset']) =>
  [years && `${years} 年`, months && `${months} 個月`].filter(Boolean).join(' ') || `${days} 天`

// 生辰照稿的寫法：「女，國曆 1990 年 5 月 15 日 08:30（辰時）」
function whoText(p: Person): string {
  const [y, m, d] = p.date.split('-').map(Number)
  const hour = typeof p.timeIndex === 'number' ? `${TIMES[p.timeIndex][0]}時` : '不知道時辰'
  return `${p.gender}，國曆 ${y} 年 ${m} 月 ${d} 日 ${isClock(p.clock) ? `${p.clock}（${hour}）` : hour}`
}

// 手機：大運、流年是一整排左右滑動；平板以上一眼看得完
const NARROW = '(max-width: 719px)'
const useNarrow = () => useSyncExternalStore(
  (cb) => {
    const m = matchMedia(NARROW)
    m.addEventListener('change', cb)
    return () => { m.removeEventListener('change', cb) }
  },
  () => matchMedia(NARROW).matches,
)

// 把第 i 格捲到那一排的正中間；只捲那一排，頁面不動
function centerCell(row: RefObject<HTMLElement | null>, i: number, smooth: boolean) {
  const box = row.current, cell = box?.children[i]
  if (!box || !cell) return
  const b = box.getBoundingClientRect(), c = cell.getBoundingClientRect()
  box.scrollBy({ left: c.left + c.width / 2 - b.left - b.width / 2, behavior: smooth && !prefersReduced() ? 'smooth' : 'instant' })
}

// 目前走到哪一步大運；還沒起運是 -1
const stepAt = (chart: BaziChart, now: number) => chart.luck.findIndex((s) => s.year <= now && now < s.year + 10)
function yearAt(chart: BaziChart, year: number): FlowYear {
  const stem = STEMS[(year + 6) % 10], branch = BRANCHES[(year + 8) % 12], day = chart.pillars[2].stem
  return { year, stem, branch, stemGod: tenGod(day, stem), branchGod: tenGod(day, hiddenStems(branch)[0]) }
}

function Luck({ chart, plain, now, sel, setSel }: { chart: BaziChart; plain: Plain; now: number; sel: number; setSel: (i: number) => void }) {
  const current = stepAt(chart, now)
  const thisYear = yearAt(chart, now)
  const step = chart.luck[sel]
  const narrow = useNarrow()
  const stepRow = useRef<HTMLDivElement>(null)
  const yearRow = useRef<HTMLOListElement>(null)
  // 打開時停在現在那一步；換一步大運，流年停在今年（那十年沒有今年就停在第一年）
  useLayoutEffect(() => { centerCell(stepRow, Math.max(0, current), false) }, [narrow, current])
  useLayoutEffect(() => { centerCell(yearRow, Math.max(0, step.years.findIndex((y) => y.year === now)), false) }, [narrow, step, now])
  return (
    <section className="ml-bz-luck" aria-label="現在走什麼運" data-testid="ml-bz-luck">
      <div className="ml-bz-luck-head">
        <h2 className="ml-bz-h">現在走什麼運</h2>
        <p className="ml-bz-note">{narrow ? '左右滑動' : '由右往左看'}，點一步大運看那十年。歲數是虛歲</p>
      </div>
      <div className="ml-bz-steps" data-n="9" role="group" aria-label="大運九步" ref={stepRow} data-testid="ml-bz-steps" data-ml-marquee>
        {chart.luck.map((s, i) => (
          <button
            key={s.year} type="button" className="ml-bz-step" data-testid="ml-bz-step" data-now={i === current || undefined}
            aria-pressed={i === sel} aria-label={`${s.age} 歲起，${s.stem}${s.branch}大運，${s.stemGod}、${s.branchGod}，${s.year} 年起${i === current ? '，現在走這一步' : ''}`}
            onClick={() => { setSel(i); centerCell(stepRow, i, true) }}
          >
            <span>{s.age} 歲</span>
            <YearBody y={s} />
            <span>{s.year}</span>
          </button>
        ))}
      </div>
      <h3 className="ml-bz-h3" data-testid="ml-bz-years-title">{step.stem}{step.branch}大運裡的十年{!narrow && '（由右往左看）'}</h3>
      {/* 流年沒有可點的東西：手機上讓整排可以用鍵盤聚焦，左右鍵捲動 */}
      <ol className="ml-bz-steps" data-n="10" data-testid="ml-bz-years" ref={yearRow} tabIndex={narrow ? 0 : undefined} aria-label={`${step.stem}${step.branch}大運裡的十年`} data-ml-marquee>
        {step.years.map((y) => (
          <li key={y.year} className="ml-bz-step" data-testid="ml-bz-year" data-now={y.year === now || undefined} aria-current={y.year === now ? 'date' : undefined}>
            <span>{y.year}</span>
            <YearBody y={y} />
          </li>
        ))}
      </ol>
      <div className="ml-bz-say" data-testid="ml-bz-say">
        <p data-testid="ml-bz-say-step"><b>{sel === current ? '這十年' : `${step.stem}${step.branch}那十年`}</b>{stepText(plain, step)}</p>
        <p data-testid="ml-bz-say-year"><b>今年{thisYear.stem}{thisYear.branch}</b>{yearText(plain, chart.luck[current], thisYear)}</p>
      </div>
      <p className="ml-bz-note" data-testid="ml-bz-start">
        大運{chart.forward ? '順行' : '逆行'}，出生後約 {spanText(chart.startOffset)}起運。流年從立春換。
      </p>
    </section>
  )
}

export default function BaziPage({ params }: { params: URLSearchParams }) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [person, setPerson] = useState<Person | null>(null)
  const [others, setOthers] = useState<Person[]>([])
  // 紫微、星盤填過的生辰：有值時表單只問缺的欄位
  const [carried, setCarried] = useState<Person | null>(null)
  const [date, setDate] = useState('')
  const [mode, setMode] = useState<TimeMode>('clock')
  const [clock, setClock] = useState('')
  const [hour, setHour] = useState<number | null>(null)
  const [gender, setGender] = useState<Gender | null>(null)

  const fill = (p: Person | null) => {
    setDate(p?.date ?? '')
    setClock(isClock(p?.clock) ? p!.clock! : '')
    setHour(typeof p?.timeIndex === 'number' ? p.timeIndex : null)
    setMode(!p || isClock(p.clock) || p.timeIndex === null ? 'clock' : p.timeIndex === 'unknown' ? 'unknown' : 'hour')
    setGender(p?.gender ?? null)
  }
  const open = (s: PersonStore) => {
    setOthers(s.others)
    setPerson(s.current)
    fill(s.current)
    setCarried(ready(s.current) ? null : s.current)
    setPhase(ready(s.current) ? 'chart' : 'form')
  }

  useEffect(() => {
    setRealm('east')
    let alive = true
    const given = personFromParams(params)
    if (given) open({ current: given, others: [], undecided: false })
    else {
      loadPerson().then((s) => {
        if (!alive) return
        if (s.undecided && s.current) {
          setOthers([s.current, ...s.others])
          setPhase('choose')
        } else open(s)
      })
    }
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const chart = useMemo(() => (phase === 'chart' && ready(person) ? buildBazi(inputOf(person)) : null), [phase, person])

  const askTime = !carried || carried.timeIndex === null
  const askGender = !carried || carried.gender === null
  const timeOk = !askTime || (mode === 'clock' ? isClock(clock) : mode === 'hour' ? hour !== null : true)
  const canMake = validDate(date) && timeOk && gender !== null
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canMake) return
    // 只知道時辰＝幾點幾分不知道，星盤就不再問一次
    const time: Partial<Person> = !askTime ? {}
      : mode === 'clock' ? { clock } : mode === 'hour' ? { clock: 'unknown', timeIndex: hour } : { timeIndex: 'unknown' }
    setPerson(await updatePerson({ date, gender, ...time }))
    setCarried(null)
    setPhase('chart')
    window.scrollTo(0, 0)
  }
  const redo = () => { fill(person); setCarried(null); setPhase('form') }
  const clear = async () => {
    await clearPerson()
    open({ current: null, others: [], undecided: false })
  }
  const pick = async (p: Person) => open(await choosePerson(p))

  if (phase === 'loading') return <section className="ml-view ml-bazi" data-testid="ml-bazi" data-phase="loading" />
  if (phase === 'choose') {
    return <section className="ml-view ml-bazi" data-testid="ml-bazi" data-phase="choose"><BirthChooser people={others} onPick={pick} /></section>
  }

  const method = <p className="ml-bz-note" data-testid="ml-bz-method">以出生地時鐘時間排盤，節氣時刻用台灣時間。</p>
  const privacy = <p className="ml-privacy" data-testid="ml-bz-privacy">生辰只存在這台裝置，不會上傳</p>

  if (phase === 'form' || !chart || !person) {
    return (
      <section className="ml-view ml-bazi" data-testid="ml-bazi" data-phase="form">
        <form className="ml-zform" data-testid="ml-bz-form" onSubmit={submit}>
          <div className="ml-zhead">
            <span className="ml-z-sub">四柱八字・生辰</span>
            <h1 className="ml-z-title">你的生辰</h1>
          </div>
          {carried && <BirthCarried person={carried} need={`再選${[askTime && '出生時間', askGender && '性別'].filter(Boolean).join('、')}就能排。`} onEdit={() => setCarried(null)} />}
          {!carried && <div className="ml-field">
            <span className="ml-field-k">出生日期（西曆）</span>
            <DatePicker testid="ml-bz-date" min="1900-01-01" max={todayIso()} value={date} onChange={setDate} />
          </div>}
          {askTime && <div className="ml-field" role="group" aria-label="出生時間">
            <span className="ml-field-k">出生時間</span>
            <div className="ml-bz-modes">
              {([['clock', '知道幾點幾分'], ['hour', '只知道時辰'], ['unknown', '不知道']] as const).map(([m, label]) => (
                <button key={m} type="button" className="ml-pill" data-testid={`ml-bz-mode-${m}`} aria-pressed={mode === m} onClick={() => setMode(m)}>
                  <span className="ml-pill-name">{label}</span>
                </button>
              ))}
            </div>
            {mode === 'clock' && <input type="time" aria-label="幾點幾分" data-testid="ml-bz-time" value={clock} onChange={(e) => setClock(e.target.value)} />}
            {mode === 'hour' && (
              <div className="ml-pills">
                {TIMES.map(([name, range], i) => (
                  <button key={name} type="button" className="ml-pill" data-testid={`ml-bz-hour-${i}`} aria-pressed={hour === i} onClick={() => setHour(i)}>
                    <span className="ml-pill-name">{name}</span>
                    <span className="ml-pill-range">{range}</span>
                  </button>
                ))}
              </div>
            )}
            {mode === 'unknown' && <p className="ml-bz-note">不知道時辰也能排，會少掉時柱，不會亂猜。</p>}
          </div>}
          {askGender && <div className="ml-field" role="group" aria-label="性別">
            <span className="ml-field-k">性別（決定大運順行或逆行）</span>
            <div className="ml-pills ml-pills-gender">
              {(['男', '女'] as const).map((g) => (
                <button key={g} type="button" className="ml-pill" data-testid={`ml-bz-gender-${g}`} aria-pressed={gender === g} onClick={() => setGender(g)}>
                  <span className="ml-pill-name">{g}</span>
                </button>
              ))}
            </div>
          </div>}
          {method}
          {privacy}
          <div className="ml-zactions">
            <button type="submit" className="ml-zcta" data-testid="ml-bz-make" disabled={!canMake}>排八字</button>
          </div>
        </form>
      </section>
    )
  }

  return <ChartView key={whoText(person)} chart={chart} person={person} onRedo={redo} onClear={clear} foot={<>{method}{privacy}</>} others={<OtherBirths others={others} onPick={pick} />} />
}

function ChartView({ chart, person, onRedo, onClear, foot, others }: { chart: BaziChart; person: Person; onRedo: () => void; onClear: () => void; foot: ReactNode; others: ReactNode }) {
  const now = flowYearAt(todayIso())
  const [plain] = useState(() => plainOf(chart)) // 換一個人整頁重建（key），不用重算
  // 還沒起運先看第一步
  const current = stepAt(chart, now)
  const [sel, setSel] = useState(Math.max(0, current))
  return (
    <section className="ml-view ml-bazi" data-testid="ml-bazi" data-phase="chart">
      <div className="ml-bz-top">
        <div className="ml-bz-side">
          <span className="ml-z-sub">四柱八字</span>
          <p className="ml-bz-who" data-testid="ml-bz-who">{whoText(person)}<br />{chart.lunarText}，{chart.monthJie}後換{chart.pillars[1].branch}月</p>
          <button type="button" className="ml-bz-redo" data-testid="ml-bz-redo" onClick={onRedo}>重新輸入生辰</button>
          <h1 className="ml-bz-head" data-testid="ml-bz-head"><Title lines={plain.head.title} /></h1>
          <p className="ml-bz-body">{plain.head.text}</p>
          <Todo text={plain.head.todo} />
          {chart.warnings.length > 0 && (
            <ul className="ml-bz-warn" data-testid="ml-bz-warn" aria-label="提醒">
              {chart.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}
        </div>
        <PillarTable chart={chart} />
      </div>
      <Judge plain={plain} />
      <Luck chart={chart} plain={plain} now={now} sel={sel} setSel={setSel} />
      <Scene id="work" side="left" label="文昌，適合做什麼工作" img="/mingli/east/wenchang.webp" say={plain.work} />
      <Scene id="love" side="right" label="月老，感情與人際" img="/mingli/home/yuelao.webp" say={plain.love} />
      {/* 還沒起運、或選回別步大運：AI 看的是畫面上選中的那一步 */}
      <BaziAi chart={chart} plain={plain} luck={current < 0 && sel === 0 ? undefined : chart.luck[sel]} year={yearAt(chart, now)} />
      <div className="ml-bz-foot">
        {foot}
        <div className="ml-zactions ml-zactions-start">
          <button type="button" className="ml-ghost" data-testid="ml-bz-clear" onClick={onClear}>清除這台裝置上的生辰</button>
          {others}
        </div>
      </div>
    </section>
  )
}
