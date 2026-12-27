import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import './zwPage.css'
import { setRealm } from '../../ui/fx'
import { AI_LIMIT_TEXT, clipContext, clipQuestion, proxyUrl, ziweiFacts } from '../../ai'
import type { AiFocus } from '../../ai'
import { AiHelpLine, AiLoading, AiRefusalView } from '../../ui/AiReadingView'
import FollowupPanel from './FollowupPanel'
import { hash } from '../../storage/baziReading'
import { useZiweiReading } from './useZiweiReading'
import { useZiweiFollowup } from './useZiweiFollowup'
import { session, updateSession } from '../../ui/session'
import { MAX_QUESTION_LEN } from '../../ui/QuestionBar'
import ContextField from '../../ui/ContextField'
import DatePicker from '../../ui/DatePicker'
import Phrases from '../../ui/Phrases'
import ChartTabs from '../../ui/ChartTabs'
import { BirthGate } from '../../ui/BirthPage'
import { BirthWho } from '../../ui/BirthHead'
import { OtherBirths } from '../../ui/BirthKit'
import { bgOf, IMAGES } from '../../ui/images'
import { ziweiBirthOf } from '../../storage/birth'
import type { Birth, Person } from '../../storage/birth'
import { useBirth } from '../../storage/useBirth'
import type { BirthState } from '../../storage/useBirth'
import { TIMES } from '../../storage/times'
import { clearThreadsOf, threadKey } from '../../storage/followup'
import { buildChart, candidates, horoscope, sortMinorStars } from '../engine'
import type { Gender, HoroscopeFacts, HoroscopeLayer, ZiweiFacts, ZiweiPalace, ZiweiStar } from '../engine'
import { BRANCHES, palaceByBranch, palaceReadout, periodReadout, periodWord } from './readout'
import type { LayerChoice, PalaceReadout } from './readout'
import { plainDecade, plainPeriod, plainReading } from './plain'
import type { PlainBlock, PlainPeriod } from './plain'

// 宮格 4×4：外圈十二宮的地支位置 [列, 欄]
const CELL: Record<string, [number, number]> = {
  巳: [1, 1], 午: [1, 2], 未: [1, 3], 申: [1, 4],
  辰: [2, 1], 酉: [2, 4],
  卯: [3, 1], 戌: [3, 4],
  寅: [4, 1], 丑: [4, 2], 子: [4, 3], 亥: [4, 4],
}
const BRANCH_ORDER = Object.keys(CELL)

const yangStems = '甲丙戊庚壬'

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

// 網址帶參數（測試用）：?d=1990-07-05&t=4&g=男，t 可為 unknown
function personFromParams(params: URLSearchParams): Person | null {
  const d = params.get('d')
  const t = params.get('t')
  const g = params.get('g')
  if (!d || !validDate(d) || (g !== '男' && g !== '女')) return null
  const make = (timeIndex: Person['timeIndex']): Person => ({ date: d, clock: null, timeIndex, gender: g, cityId: null })
  if (t === 'unknown') return make('unknown')
  const n = t === null || t === '' ? NaN : Number(t)
  return Number.isInteger(n) && n >= 0 && n <= 12 ? make(n) : null
}

const soulStars = (f: ZiweiFacts) => {
  const p = f.palaces.find((x) => x.isSoul)
  return p && p.majorStars.length ? p.majorStars.map((s) => s.name).join('、') : '空宮'
}

const LAYER_CHOICES: LayerChoice[] = ['natal', 'decadal', 'yearly', 'monthly', 'daily']
const LAYER_ORIG: Record<LayerChoice, string> = { natal: '本命', decadal: '大限', yearly: '流年', monthly: '流月', daily: '流日' }

// 某宮的三方四正：對宮與左右三合
const surroundOf = (branch: string): string[] => {
  const i = BRANCHES.indexOf(branch as (typeof BRANCHES)[number])
  return [4, 6, 8].map((n) => BRANCHES[(i + n) % 12])
}

const starText = (s: ZiweiStar) => `${s.name}${s.brightness ?? ''}${s.mutagen ? `化${s.mutagen}` : ''}`

// 開盤動畫：這台裝置第一次排盤完整播（約 1.9 秒），之後縮短（約 0.5 秒）；播放中點一下直接顯示結果
const INTRO_KEY = 'ml-zw-intro-seen'
function useChartIntro() {
  const [mode, setMode] = useState<'full' | 'short' | null>(() => {
    try { return localStorage.getItem(INTRO_KEY) ? 'short' : 'full' } catch { return 'short' }
  })
  useEffect(() => {
    if (!mode) return
    try { localStorage.setItem(INTRO_KEY, '1') } catch { /* 無痕模式存不了，下次照樣完整播 */ }
    const t = setTimeout(() => setMode(null), mode === 'full' ? 2000 : 600)
    return () => clearTimeout(t)
  }, [mode])
  return { mode, skip: () => setMode(null) }
}

const Mut = ({ m }: { m?: string }) => (m ? <span className="ml-zm" data-m={m}>{m}</span> : null)

function Chart({ facts, gender, sel, onSel, layer, hs }: {
  facts: ZiweiFacts; gender: Gender; sel: string; onSel: (b: string) => void; layer: LayerChoice; hs: HoroscopeFacts | null
}) {
  const yin = yangStems.includes(facts.chineseDate[0]) ? '陽' : '陰'
  const L: HoroscopeLayer | null = hs && layer !== 'natal' ? hs[layer] : null
  const around = sel ? surroundOf(sel) : []
  const intro = useChartIntro()
  const soulIdx = BRANCHES.indexOf(facts.palaces.find((x) => x.isSoul)!.branch as (typeof BRANCHES)[number])
  const firstAge = Math.min(...facts.palaces.map((p) => p.decadalRange[0]))
  return (
    <div
      className="ml-chart" data-testid="ml-chart" data-layer={layer} data-intro={intro.mode ?? undefined}
      role="group" aria-label="紫微十二宮命盤" onPointerDownCapture={intro.skip}
    >
      {BRANCH_ORDER.map((branch) => {
        const p = palaceByBranch(facts, branch)
        // 開盤順序：從命宮起，照兄弟、夫妻…的方向（地支逆行）一宮一宮亮
        const order = (soulIdx - BRANCHES.indexOf(branch as (typeof BRANCHES)[number]) + 12) % 12
        const [row, col] = CELL[branch]
        const lmuts = L ? L.mutagens.filter((m) => m.branch === branch) : []
        return (
          <button
            key={branch}
            type="button"
            className="ml-palace"
            data-testid="ml-palace"
            data-branch={branch}
            data-stars={p.majorStars.map((s) => s.name).join(',')}
            data-soul={p.isSoul}
            data-origin={p.isOriginal}
            data-layer-soul={L ? L.soulBranch === branch : undefined}
            data-layer-key={L ? layer : undefined}
            data-surround={around.includes(branch)}
            aria-pressed={sel === branch}
            aria-label={`${p.name} ${branch}宮 ${p.majorStars.length ? p.majorStars.map((s) => s.name).join('、') : '無主星'}${L ? ` ${L.palaceNames[branch]}` : ''}`}
            style={{ gridRow: row, gridColumn: col, '--i': order } as CSSProperties}
            onClick={() => onSel(branch)}
          >
            <span className="ml-pa-stars">
              {p.majorStars.map((s) => (
                <span className="ml-pa-star" key={s.name}>
                  {s.name}
                  {s.brightness && <span className="ml-pa-br">{s.brightness}</span>}
                  <Mut m={s.mutagen} />
                </span>
              ))}
            </span>
            {p.minorStars.length > 0 && (
              <span className="ml-pa-minor">
                {sortMinorStars(p.minorStars).map((s) => <span key={s.name}>{s.name}<Mut m={s.mutagen} /></span>)}
              </span>
            )}
            {L && (
              <span className="ml-pa-layer" data-layer={layer}>
                <span className="ml-pa-over" data-testid="ml-pa-over" data-layer={layer}>{L.palaceNames[branch]}</span>
                {lmuts.map((m) => <span className="ml-pa-lmut" data-testid="ml-pa-lmut" key={m.star}>{m.star}化{m.mutagen}</span>)}
              </span>
            )}
            <span className="ml-pa-foot">
              <span className="ml-pa-name">{p.name}{p.isBody && <span className="ml-pa-tag">身宮</span>}</span>
              <span className="ml-pa-age">{p.decadalRange[0]}–{p.decadalRange[1]}</span>
              <span className="ml-pa-branch">{p.stem}{branch}</span>
            </span>
          </button>
        )
      })}
      <div className="ml-zcenter">
        <span className="ml-zc-wide">{yin}{gender}，農曆{facts.lunarDate.replace('闰', '閏').replace(/^.*年/, '')}</span>
        <b className="ml-zc-title">{facts.fiveElementsClass}</b>
        <span>{firstAge} 歲起走第一個十年</span>
        <span data-testid="ml-soul">命主{facts.soul}，身主{facts.body}</span>
        <span className="ml-zc-wide">{facts.chineseDate.split(' ').join('　')}</span>
      </div>
    </div>
  )
}

// 點宮後的完整清單：格子放不下的全列在這裡
function FullList({ p, facts, L, word }: { p: ZiweiPalace; facts: ZiweiFacts; L: HoroscopeLayer | null; word: string }) {
  const around = surroundOf(p.branch)
  const nameAt = (b: string) => `${palaceByBranch(facts, b).name}（${b}）`
  const rows: [string, string][] = [
    ['宮位', `${p.stem}${p.branch}・${p.name}${p.isBody ? '・身宮' : ''}${p.isSoul ? '・命宮' : ''}${p.isOriginal ? '・來因宮' : ''}`],
    ['主星', p.majorStars.length ? p.majorStars.map(starText).join('、') : '無主星'],
    ['輔星', p.minorStars.length ? sortMinorStars(p.minorStars).map(starText).join('、') : '無'],
    ['雜曜', p.adjectiveStars.length ? p.adjectiveStars.join('、') : '無'],
    ['長生十二', p.changsheng12],
    ['博士十二', p.boshi12],
    ['大限', `${p.decadalRange[0]}–${p.decadalRange[1]} 歲`],
    ['小限歲數', p.ages.join('、')],
    ['三方四正', `對宮 ${nameAt(around[1])}；三合 ${nameAt(around[0])}、${nameAt(around[2])}`],
  ]
  if (L) {
    rows.push([`${word}宮名`, L.palaceNames[p.branch]])
    const lm = L.mutagens.filter((m) => m.branch === p.branch)
    rows.push([`${word}四化`, lm.length ? lm.map((m) => `${m.star}化${m.mutagen}`).join('、') : '無'])
    rows.push([`${word}星`, (L.stars[p.branch] ?? []).join('、') || '無'])
    if (L.suiqian && L.jiangqian) {
      rows.push(['流年歲前', L.suiqian[p.branch]])
      rows.push(['流年將前', L.jiangqian[p.branch]])
    }
  }
  return (
    <dl className="ml-pfull" data-testid="ml-palace-full">
      {rows.map(([k, v]) => (
        <div className="ml-pfull-row" key={k}>
          <dt className="ml-pfull-k">{k}</dt>
          <dd className="ml-pfull-v">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

// 點一宮的說明：電腦放在左欄；手機與平板從下方滑出（<dialog>：Esc、點外面、關閉鈕都能關）
function PalacePanel({ detail, facts, branch, L, word, onClose }: {
  detail: PalaceReadout; facts: ZiweiFacts; branch: string; L: HoroscopeLayer | null; word: string; onClose: () => void
}) {
  const wide = useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia('(min-width: 1100px)')
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia('(min-width: 1100px)').matches,
  )
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [wide])
  const body = (
    <div className="ml-pdetail" data-testid="ml-palace-detail" data-branch={branch} aria-live="polite">
      <div className="ml-pdetail-head">
        <h2 className="ml-v-h2" id="ml-pdetail-t">{detail.title}</h2>
        <button type="button" className="ml-v-link" data-testid="ml-palace-close" onClick={onClose}>{wide ? '回到整張盤' : '關閉'}</button>
      </div>
      {detail.sentences.map((s, k) => <p key={k}>{s}。</p>)}
      <p className="ml-zw-basis" data-testid="ml-basis"><span className="ml-v-gd ml-v-bk">依據</span>{detail.basis}</p>
      <FullList p={palaceByBranch(facts, branch)} facts={facts} L={L} word={word} />
    </div>
  )
  if (wide) return body
  return (
    <dialog
      ref={ref} className="ml-v ml-zw-sheet" data-testid="ml-palace-sheet" aria-labelledby="ml-pdetail-t"
      onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      {body}
    </dialog>
  )
}

const Basis = ({ text }: { text: string }) => <p className="ml-zw-basis" data-testid="ml-plain-basis"><span className="ml-v-gd ml-v-bk">依據</span>{text}</p>

const Do = ({ text }: { text: string }) => <p className="ml-zw-do"><b>可以這樣做</b><span>{text}</span></p>

function Topic({ name, b, testid }: { name: string; b: PlainBlock; testid: string }) {
  return (
    <section data-testid={testid}>
      <h3 className="ml-zw-k">{name}</h3>
      <h2 className="ml-v-h2"><Phrases text={b.title} /></h2>
      <p className="ml-zw-lead">{b.lead}</p>
      <Do text={b.act} />
      <Basis text={b.basis} />
    </section>
  )
}

const Period = ({ p, testid }: { p: PlainPeriod; testid: string }) => (
  <div data-testid={testid}>
    <p><b className="ml-zw-pk">{p.label}</b>{p.text}</p>
    <Basis text={p.basis} />
  </div>
)

// 十年一格，由右往左；手機左右滑，一打開就把現在這格放中間
function Decades({ facts, age }: { facts: ZiweiFacts; age: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const cells = [...facts.palaces].sort((a, b) => a.decadalRange[0] - b.decadalRange[0]).slice(0, 9).reverse()
  useEffect(() => {
    const box = ref.current
    const now = box?.querySelector<HTMLElement>('[aria-current]') ?? box?.lastElementChild as HTMLElement | null
    if (box && now) box.scrollLeft = now.offsetLeft - (box.clientWidth - now.offsetWidth) / 2
  }, [age])
  return (
    <div className="ml-zw-dc" ref={ref} tabIndex={0} role="group" aria-label="每十年的運" data-testid="ml-decades">
      {cells.map((p) => {
        const now = age >= p.decadalRange[0] && age <= p.decadalRange[1]
        return (
          <div key={p.branch} data-testid="ml-decade" aria-current={now ? 'true' : undefined}>
            <small>{p.decadalRange[0]}–{p.decadalRange[1]} 歲</small>
            {p.majorStars.length ? p.majorStars.map((s) => <b key={s.name}>{s.name}<Mut m={s.mutagen} /></b>) : <b>無主星</b>}
            <span>{p.name}</span>
          </div>
        )
      })}
    </div>
  )
}

const LEGEND = [['祿', '順利'], ['權', '主導'], ['科', '名聲'], ['忌', '卡住']] as const
// 兩個日期在這一層是不是同一段時間（同一個大限、同一個流年、同一個流月、同一天）；本命跟日期無關
const samePeriod = (input: Parameters<typeof horoscope>[0], layer: LayerChoice, a: string, b: string): boolean => {
  if (layer === 'natal' || a === b) return true
  if (layer === 'daily') return false
  try {
    const [x, y] = [horoscope(input, a), horoscope(input, b)]
    return x[layer].stem + x[layer].branch === y[layer].stem + y[layer].branch && (layer === 'decadal' || x.lunar.year === y.lunar.year)
  } catch {
    return false
  }
}
const nextYear = (iso: string) => `${Number(iso.slice(0, 4)) + 1}${iso.slice(4) === '-02-29' ? '-02-28' : iso.slice(4)}`

interface ChartProps { person: Person; birth: Birth; timeIndex: number; assumed?: number; state: BirthState; onBack?: () => void; onClear: () => void }

function ZiweiChart({ person, birth, timeIndex, assumed, state, onBack, onClear }: ChartProps) {
  const input = useMemo(() => ({ solarDate: birth.solarDate, timeIndex, gender: birth.gender }), [birth, timeIndex])
  const facts = useMemo(() => buildChart(input), [input])
  // 點過的宮；null＝左欄是整張盤的白話
  const [picked, setPicked] = useState<string | null>(null)
  const sel = picked ?? facts.soulBranch
  // 運限：查詢日（預設今天）與目前看哪一層
  const [layer, setLayer] = useState<LayerChoice>('natal')
  const [queryDate, setQueryDate] = useState(todayIso)
  const hs = useMemo(() => horoscope(input, queryDate), [input, queryDate])
  const L = layer !== 'natal' ? hs[layer] : null
  // 今天以外的日期，按鈕與說明改用「那一年」這類說法
  const isToday = queryDate === todayIso()
  const word = (k: LayerChoice) => periodWord(k, isToday)

  // 不叫 AI 的白話
  const plain = useMemo(() => plainReading(facts), [facts])
  const decade = plainDecade(facts, hs, word('decadal'))
  const year = plainPeriod(facts, hs.yearly, word('yearly'))
  const now = layer === 'natal' ? null : layer === 'decadal' ? decade : layer === 'yearly' ? year : plainPeriod(facts, hs[layer], word(layer))

  // 想問的事（選填）：預設帶別頁問過的，畫面看得到、可改可清；只影響 AI，留空就看整體運勢
  const [ask, setAsk] = useState(session.question)
  const changeAsk = (v: string) => {
    setAsk(v)
    updateSession({ question: v })
  }
  // 補充近況（選填）：跟問題一樣只影響 AI
  const [context, setContext] = useState(session.context)
  const changeContext = (v: string) => {
    setContext(v)
    updateSession({ context: v })
  }
  // AI 解讀整張命盤：紫微沒有吉凶，tone 固定送「平」；生辰不送，只送排好的盤
  const aiFacts = useMemo(() => ziweiFacts(facts, hs, layer), [facts, hs, layer])
  // 問題與近況也算進 key：改了，已顯示的解讀就清掉、回到按鈕狀態
  const keyOf = (q: string, f: unknown) => JSON.stringify([q.trim(), clipContext(context) ?? '', f])
  const chartKey = keyOf(ask, aiFacts)
  // 追問：對話串存在本機，一張盤一串
  const followup = useZiweiFollowup({
    threadKey: threadKey(birth.solarDate, timeIndex, birth.gender),
    factsFor: (l: AiFocus, date: string) => {
      try {
        return ziweiFacts(facts, l === 'natal' ? undefined : horoscope(input, date), l)
      } catch {
        return null
      }
    },
    layer,
    date: queryDate,
    context: clipContext(context),
    goTo: (l, date) => {
      setLayer(l)
      setQueryDate(date)
    },
  })
  // 只有按按鈕、點建議問題才叫 AI；寫好就加進對話串（換層、改問題也照問的當時記）
  const { ai, ask: askAi } = useZiweiReading(chartKey)
  const send = (q: string, l: LayerChoice, date: string, f: Record<string, unknown>) => {
    const ctx = clipContext(context)
    void askAi(keyOf(q, f), { kind: 'ziwei', question: clipQuestion(q.trim()), facts: f, tone: '平', focus: l, context: ctx }, (reading) =>
      followup.addReading({ type: 'reading', q: q.trim(), layer: l, date, reading, ...(ctx && { ctx: hash(ctx) }) }))
  }
  // 這一題（同樣的問題、同一層、同一段時間）解讀過了沒：有就不再出現「問」，要按「重新解讀」才會再叫
  const answered = useMemo(() => {
    const ctx = clipContext(context)
    return followup.entries.some((e) => e.type === 'reading' && e.q === ask.trim() && e.layer === layer && (!ctx || e.ctx === hash(ctx)) && samePeriod(input, layer, e.date, queryDate))
  }, [followup.entries, ask, context, layer, queryDate, input])
  const canAsk = proxyUrl() !== ''
  // 存的對話串還沒讀完，先不給按，免得同一題再叫一次
  const canSend = followup.loaded && ai.status !== 'refused' && ai.status !== 'loading'
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (canSend && !answered) send(ask, layer, queryDate, aiFacts)
  }
  // 建議問題：問「明年」就連盤一起換到明年
  const pick = (q: string, next = false) => {
    changeAsk(q)
    if (!next) return send(q, layer, queryDate, aiFacts)
    const date = nextYear(todayIso())
    setLayer('yearly')
    setQueryDate(date)
    send(q, 'yearly', date, ziweiFacts(facts, horoscope(input, date), 'yearly'))
  }
  // 對話串一直顯示：改了問題，舊解讀照樣留著並標出當時問的事，按鈕再出現可問新的
  const showThread = followup.entries.length > 0
  const detail = useMemo(() => {
    if (!picked) return null
    if (layer === 'natal') return palaceReadout(facts, picked)
    return periodReadout(facts, picked, { key: layer, word: periodWord(layer, isToday), L: hs[layer] })
  }, [facts, picked, layer, hs, isToday])

  return (
    <>
      <div className="ml-zw-bg" style={bgOf(IMAGES.ziweiBg)} aria-hidden="true" />
      <div className="ml-zw-hd" data-followup-loaded={followup.loaded}>
        <div className="ml-zw-l">
          <ChartTabs now="ziwei" />
          <BirthWho person={person} assumed={assumed} onEdit={state.redo} />
          {onBack && <button type="button" className="ml-v-link ml-zw-back" data-testid="ml-back-candidates" onClick={onBack}>回到 13 張可能的盤</button>}
          <div className="ml-zw-sum" data-picked={picked !== null}>
            {now ? (
              <div data-testid="ml-plain-now">
                <p className="ml-zw-k">{now.label}</p>
                <h1 className="ml-v-h1"><Phrases text={now.text} /></h1>
                <Basis text={now.basis} />
                <p className="ml-zw-info" data-testid="ml-layer-info" data-layer={layer} data-soul={L!.soulBranch}>
                  {word(layer)}（{LAYER_ORIG[layer]}・{L!.stem}{L!.branch}）的重心在{L!.soulBranch}宮，農曆{hs.lunar.year}年{hs.lunar.month}月{hs.lunar.day}日，虛歲 {hs.nominalAge}
                  {layer === 'decadal' && hs.isChildhood ? '（童限）' : ''}
                </p>
              </div>
            ) : (
              <div data-testid="ml-plain-self">
                <h1 className="ml-v-h1"><Phrases text={plain.self.title} /></h1>
                <p className="ml-zw-lead">{plain.self.lead}</p>
                <Do text={plain.self.act} />
                <Basis text={plain.self.basis} />
              </div>
            )}
          </div>
          {detail && picked && <PalacePanel detail={detail} facts={facts} branch={picked} L={L} word={word(layer)} onClose={() => setPicked(null)} />}
        </div>
        <div className="ml-zw-r" data-testid="ml-layerbar">
          <div className="ml-zw-day">
            <span>運勢看哪一天</span>
            <DatePicker testid="ml-query-date" label="選擇查詢日期" min="1900-01-01" max="2100-12-31" value={queryDate} onChange={(v) => setQueryDate(v || todayIso())} />
          </div>
          <div className="ml-v-sg" role="group" aria-label="看哪一段時間">
            {LAYER_CHOICES.map((k) => (
              <button key={k} type="button" data-testid={`ml-layer-${k}`} data-layer={k} aria-label={`${word(k)}（${LAYER_ORIG[k]}）`} aria-pressed={layer === k} onClick={() => setLayer(k)}>{word(k)}</button>
            ))}
          </div>
          <Chart facts={facts} gender={birth.gender} sel={sel} onSel={setPicked} layer={layer} hs={hs} />
          <div className="ml-zw-cap">
            <p data-testid="ml-layer-hint" data-layer={layer}>
              {layer === 'natal' ? '點任一宮看說明。亮的四格一起看。廟旺有力，陷比較費力' : `藍框是${word(layer)}的重心。點任一宮看說明`}
            </p>
            <p className="ml-zw-lg">{LEGEND.map(([m, t]) => <span key={m}><b data-m={m}>{m}</b> {t}</span>)}</p>
          </div>
        </div>
      </div>

      <h2 className="ml-v-h2 ml-zw-s">現在走什麼運 <span className="ml-zw-wide">由右往左看，一格十年，歲數是虛歲</span></h2>
      <p className="ml-v-mu ml-zw-narrow">左右滑動，一格十年，歲數是虛歲</p>
      <Decades facts={facts} age={hs.nominalAge} />
      <div className="ml-zw-run">
        <Period p={decade} testid="ml-plain-decade" />
        <Period p={year} testid="ml-plain-year" />
      </div>
      <div className="ml-zw-tp">
        <Topic name="適合做什麼工作" b={plain.job} testid="ml-plain-job" />
        <Topic name="感情與人際" b={plain.love} testid="ml-plain-love" />
      </div>

      {canAsk && (
        <section className="ml-zw-ask" aria-label="問這張盤">
          <h2 className="ml-v-h2">想問這張盤什麼？</h2>
          <form className="ml-v-ask" onSubmit={submit}>
            <input
              data-testid="ml-ziwei-question" aria-label="想問的事，可以不填"
              placeholder="例如：今年適合換工作嗎？"
              maxLength={MAX_QUESTION_LEN} autoComplete="off" value={ask} onChange={(e) => changeAsk(e.target.value)}
            />
            {ask !== '' && <button type="button" className="ml-v-x" aria-label="清除問題" data-testid="ml-ziwei-question-clear" onClick={() => changeAsk('')}>清除</button>}
            {canSend && !answered && <button type="submit" className="ml-v-btn" data-testid="ml-ai-ziwei-btn">問</button>}
            {canSend && answered && <button type="button" className="ml-v-btn" data-testid="ml-ai-ziwei-again" onClick={() => send(ask, layer, queryDate, aiFacts)}>重新解讀</button>}
          </form>
          <p className="ml-v-mu ml-zw-count">{answered ? '這一題解讀過了，在下面。按「重新解讀」會再扣一次今天的次數，舊的留著。' : '按「問」才會請 AI 解讀，扣一次今天的次數。不寫問題就看整體。'}</p>
          <ContextField value={context} canEdit onChange={changeContext} />
          {!showThread && canSend && (
            <div className="ml-v-chips" role="group" aria-label="建議問題">
              <button type="button" data-testid="ml-zw-sug" onClick={() => pick('感情方面呢？')}>感情方面呢？</button>
              <button type="button" data-testid="ml-zw-sug" onClick={() => pick('那明年呢？', true)}>那明年呢？</button>
              <button type="button" data-testid="ml-zw-sug" onClick={() => pick('我該注意什麼？')}>我該注意什麼？</button>
            </div>
          )}
          {ai.status === 'fail' && <p className="ml-v-mu" data-testid="ml-ai-error" role="status">{ai.limited ? AI_LIMIT_TEXT : 'AI 暫時無法解讀，稍後再試'}</p>}
          {ai.status === 'fail' && <AiHelpLine />}
          {ai.status === 'loading' && <AiLoading />}
          {ai.status === 'refused' && <AiRefusalView refusal={ai.refusal} />}
        </section>
      )}
      {showThread && (
        <FollowupPanel
          entries={followup.entries}
          status={followup.status}
          refusal={followup.refusal}
          canAsk={canAsk}
          suggestions={['感情方面呢？', '那明年呢？', '我該注意什麼？']}
          onSend={followup.send}
          onClear={followup.clear}
        />
      )}
      <BirthFoot state={state} onClear={onClear} />
    </>
  )
}

function BirthFoot({ state, onClear }: { state: BirthState; onClear: () => void }) {
  return (
    <div className="ml-zw-ft">
      <button type="button" className="ml-v-ol" data-testid="ml-clear-birth" onClick={onClear}>刪除生日</button>
      <OtherBirths others={state.others} onPick={state.pick} />
      <p className="ml-v-mu" data-testid="ml-privacy-line">生日只存在這台裝置，不會上傳。問問題時只送出盤和你寫的字，不含生日。</p>
    </div>
  )
}

const ready = (p: Person) => ziweiBirthOf(p) !== null
const lack = (p: Person) => `再選${[p.timeIndex === null && '時辰', p.gender === null && '性別'].filter(Boolean).join('、')}就能排。`

export default function ZiweiPage({ params, testid = 'ml-ziwei' }: { params: URLSearchParams; testid?: string }) {
  const [given] = useState(() => personFromParams(params))
  const state = useBirth(ready, given)
  const { phase, person } = state
  useEffect(() => { setRealm('east') }, [])
  const birth = useMemo(() => (person ? ziweiBirthOf(person) : null), [person])
  // 不知道時辰：先列 13 張，選了才進盤；換一份生辰就重選
  const [pick, setPick] = useState<{ birth: Birth; i: number } | null>(null)
  const picked = pick && pick.birth === birth ? pick.i : null
  const unknown = phase === 'chart' && birth?.timeIndex === null
  const cands = useMemo(() => (unknown && birth ? candidates(birth.solarDate, birth.gender) : []), [unknown, birth])
  const clear = async () => {
    if (birth) await clearThreadsOf(birth)
    await state.clear()
  }

  if (phase !== 'chart' || !person || !birth) return <div className="ml-zw-gate" data-testid={testid} data-phase={phase}><BirthGate birth={state} need={lack} /></div>

  const timeIndex = birth.timeIndex ?? picked
  if (timeIndex === null) {
    return (
      <section className="ml-v ml-zw" data-testid={testid} data-phase="candidates">
        <ChartTabs now="ziwei" />
        <BirthWho person={person} onEdit={state.redo} />
        <h1 className="ml-v-h1 ml-zw-ch">13 張可能的命盤</h1>
        <p className="ml-zw-lead">不知道時辰，先把每個時辰的命盤都排出來。點一張，看那個時辰的樣子。</p>
        <div className="ml-cands">
          {cands.map((f, i) => (
            <button key={i} type="button" className="ml-cand" data-testid="ml-candidate" data-index={i} onClick={() => { setPick({ birth, i }); window.scrollTo(0, 0) }}>
              <span className="ml-cand-t">{TIMES[i][0]}時<span className="ml-cand-r">{TIMES[i][1]} 點</span></span>
              <span className="ml-cand-s">命宮 {soulStars(f)}</span>
            </button>
          ))}
        </div>
        <BirthFoot state={state} onClear={clear} />
      </section>
    )
  }
  return (
    <section className="ml-v ml-zw" data-testid={testid} data-phase="chart">
      <ZiweiChart
        key={`${birth.solarDate}|${timeIndex}|${birth.gender}`}
        person={person} birth={birth} timeIndex={timeIndex} assumed={birth.timeIndex === null ? timeIndex : undefined}
        state={state} onBack={birth.timeIndex === null ? () => setPick(null) : undefined} onClear={clear}
      />
    </section>
  )
}
