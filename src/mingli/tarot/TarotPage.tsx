import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import '../ui/tarot.css'
import { burstAt, prefersReduced, setRealm } from '../ui/fx'
import QuestionBar, { NEED_QUESTION } from '../ui/QuestionBar'
import { session, updateSession } from '../ui/session'
import { CARDS } from './cards'
import { backSmSrc, backSrc, faceSrc, useDeck } from './cardArt'
import { DeckSwitch } from './DeckSwitch'
import { clipContext, clipQuestion, proxyUrl, tarotFacts } from '../ai'
import ContextField from '../ui/ContextField'
import FollowupPanel from '../ziwei/ui/FollowupPanel'
import { useFollowup } from '../ui/useFollowup'
import { AiHelpLine, AiLimitLine, AiLoading, AiRefusalView } from '../ui/AiReadingView'
import { useAiReading } from '../ui/useAiReading'
import { useSaveRecord } from '../ui/useSaveRecord'
import ComboPicker from '../ui/ComboPicker'
import { drawThree, nextSeed, SEED_RANGE, seedFrom, shuffle, templateReading } from './engine'

// 抽牌儀式區後面慢轉的星盤（金色細線、羅馬數字 12 宮）
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']
export function Astrolabe() {
  return (
    <svg className="ml-astro" viewBox="0 0 340 340" aria-hidden="true">
      <g className="ml-astro-spin">
        <circle cx="170" cy="170" r="158" className="ml-astro-ring" />
        <circle cx="170" cy="170" r="128" className="ml-astro-ring" />
        <circle cx="170" cy="170" r="60" className="ml-astro-ring" />
        <circle cx="170" cy="170" r="150" className="ml-astro-ticks" />
        {ROMAN.map((r, i) => {
          const a = (i * Math.PI) / 6
          const b = a + Math.PI / 12
          return (
            <g key={r}>
              <line x1={170 + 60 * Math.sin(b)} y1={170 - 60 * Math.cos(b)} x2={170 + 128 * Math.sin(b)} y2={170 - 128 * Math.cos(b)} className="ml-astro-spoke" />
              <text x={170 + 142 * Math.sin(a)} y={170 - 142 * Math.cos(a)} dy=".35em" textAnchor="middle" className="ml-astro-num">{r}</text>
            </g>
          )
        })}
        <path d="M170 110l8 52 52 8-52 8-8 52-8-52-52-8 52-8z" className="ml-astro-ring" />
      </g>
    </svg>
  )
}

const SLOT_LABELS = [['過去', 'Past'], ['現在', 'Present'], ['接下來', 'Future']] as const

// 每個牌位的進度：空 → 飛行中 → 蓋著 → 翻面 → 牌面揭露
type Phase = 'empty' | 'flying' | 'back' | 'flipped' | 'revealed'

// 牌堆每捲 STEP px 轉過一張牌
const STEP = 18

const pad = (seed: number) => String(seed).padStart(5, '0')

// 用問題＋現在時間產生新的牌序編號（放在元件外，事件裡呼叫）
const freshSeed = (question: string) => seedFrom(question, Date.now())

// 網址帶的牌序編號合法才回傳數字
function validSeed(param: string | null): number | null {
  const n = param === null || param === '' ? NaN : Number(param)
  return Number.isInteger(n) && n >= 0 && n < SEED_RANGE ? n : null
}

const initialSeed = (param: string | null, question: string) => validSeed(param) ?? freshSeed(question)

export default function TarotPage({ seedParam }: { seedParam: string | null }) {
  const [question, setQuestion] = useState(session.question)
  const [context, setContext] = useState(session.context)
  // 牌面風格（星空／水墨），跟今日一牌頁共用
  const art = useDeck()
  const [seed, setSeed] = useState(() => initialSeed(seedParam, question))
  // 第幾回抽（重新抽就加一），讓每次結果的 key 都不同
  const [round, setRound] = useState(0)
  // 網址指定了牌序時，第一次填問題不換牌序（測試與分享連結要固定）
  const pinnedSeed = useRef(validSeed(seedParam) !== null)
  const [picks, setPicks] = useState<number[]>([])
  const [phases, setPhases] = useState<Phase[]>(['empty', 'empty', 'empty'])
  const [read, setRead] = useState(false)
  const [busy, setBusy] = useState(false)
  // 目前浮起、等第二次點擊確認的牌位 index
  const [lifted, setLifted] = useState<number | null>(null)
  const deck = useMemo(() => shuffle(seed), [seed])
  const fanRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const wellRefs = useRef<(HTMLDivElement | null)[]>([])
  const picksRef = useRef<number[]>([])
  const timers = useRef<number[]>([])
  const flyers = useRef<{ el: HTMLElement; anim: Animation }[]>([])

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }
  const clearAll = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
    flyers.current.forEach((f) => {
      f.anim.cancel()
      f.el.remove()
    })
    flyers.current = []
  }

  useEffect(() => {
    setRealm('west')
    return clearAll
  }, [])

  // 捲動量換成轉過幾張牌，直接寫進舞台的 CSS 變數（不走 state，避免每個捲動事件都重繪）
  const syncOffset = () => {
    const fan = fanRef.current
    stageRef.current?.style.setProperty('--ml-off', String(fan ? fan.scrollLeft / STEP : 0))
  }
  // 捲到正中間：中間那張牌正好在最上方
  const centerFan = () => {
    const fan = fanRef.current
    if (!fan) return
    fan.scrollLeft = (fan.scrollWidth - fan.clientWidth) / 2
    syncOffset()
  }
  // 初始與抽完收起再重抽時都要重新置中
  useEffect(() => {
    if (!read) centerFan()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- centerFan 只讀 ref，不需要當依賴
  }, [read])

  const setPhase = (slot: number, phase: Phase) =>
    setPhases((cur) => cur.map((p, i) => (i === slot ? phase : p)))

  // 改問題：用新問題重新洗牌（抽牌前才會走到這裡）
  const commitQuestion = (q: string) => {
    if (q === question) return
    updateSession({ question: q })
    const keep = pinnedSeed.current && question === ''
    pinnedSeed.current = false
    setQuestion(q)
    if (!keep) setSeed(freshSeed(q))
  }

  const reset = (nextSeedValue: number) => {
    clearAll()
    setRound((r) => r + 1)
    picksRef.current = []
    setPicks([])
    setPhases(['empty', 'empty', 'empty'])
    setRead(false)
    setBusy(false)
    setLifted(null)
    setSeed(nextSeedValue)
  }

  // 兩步驟：第一次點只浮起，再點同一張才確認抽出
  const tapCard = (pos: number, btn: HTMLElement) => {
    if (!question || picksRef.current.length >= 3 || picksRef.current.includes(pos) || busy) return
    if (lifted !== pos) {
      setLifted(pos)
      return
    }
    setLifted(null)
    pick(pos, btn)
  }

  const pick = (pos: number, btn: HTMLElement) => {
    const cur = picksRef.current
    if (!question || cur.length >= 3 || cur.includes(pos) || busy) return
    const slot = cur.length
    // 先預載抽中那張的牌面，翻牌時才不會空白
    new Image().src = faceSrc(deck[pos].index, art)
    const reduce = prefersReduced()
    picksRef.current = [...cur, pos]
    setPicks(picksRef.current)
    setPhase(slot, 'flying')

    // 牌從牌堆飛到牌位
    const well = wellRefs.current[slot]!
    const from = btn.getBoundingClientRect()
    const to = well.getBoundingClientRect()
    const fly = document.createElement('div')
    fly.className = 'ml-flyer ml-cb'
    fly.innerHTML = `<img src="${backSrc(art)}" alt="" draggable="false">`
    Object.assign(fly.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` })
    document.body.append(fly)
    const dx = to.left - from.left
    const dy = to.top - from.top
    const sx = to.width / from.width
    const sy = to.height / from.height
    const anim = fly.animate(
      [
        { transform: 'translate(0,0) scale(1) rotate(0deg)', transformOrigin: '0 0' },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 60}px) scale(${(1 + sx) / 2}) rotate(-8deg)`, transformOrigin: '0 0', offset: 0.55 },
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) rotate(0deg)`, transformOrigin: '0 0' },
      ],
      { duration: reduce ? 1 : 750, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'forwards' },
    )
    const record = { el: fly, anim }
    flyers.current.push(record)
    anim.onfinish = () => {
      fly.remove()
      flyers.current = flyers.current.filter((f) => f !== record)
      setPhase(slot, 'back')
      later(() => {
        setPhase(slot, 'flipped')
        later(() => {
          setPhase(slot, 'revealed')
          burstAt(well)
        }, reduce ? 0 : 420)
        if (slot === 2) later(() => setRead(true), reduce ? 0 : 1500)
      }, reduce ? 0 : 220)
    }
  }

  const shuffleDeck = () => {
    if (busy || !question) return
    if (picks.length) return reset(freshSeed(question))
    const reduce = prefersReduced()
    const cards = [...(fanRef.current?.querySelectorAll<HTMLElement>('.ml-fan-card') ?? [])]
    setBusy(true)
    setLifted(null)
    cards.forEach((b, k) => {
      const base = getComputedStyle(b).transform
      b.animate(
        [
          { transform: base },
          { transform: `translate(${(Math.random() - 0.5) * 220}px, ${-40 - Math.random() * 80}px) rotate(${(Math.random() - 0.5) * 60}deg)` },
          { transform: base },
        ],
        { duration: reduce ? 1 : 700, delay: reduce ? 0 : k * 12, easing: 'cubic-bezier(.4,0,.2,1)' },
      )
    })
    if (fanRef.current) burstAt(fanRef.current)
    later(() => {
      setSeed(nextSeed(seed))
      setBusy(false)
      centerFan()
    }, reduce ? 0 : 720 + cards.length * 12)
  }

  // 立體傾斜＋箔面反光跟著手指走
  const tilt = (e: PointerEvent<HTMLDivElement>) => {
    const well = e.currentTarget
    const card = well.querySelector<HTMLElement>('.ml-tcard')
    if (!card) return
    const r = well.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    card.style.setProperty('--ml-ry', `${(x - 0.5) * 22}deg`)
    card.style.setProperty('--ml-rx', `${(0.5 - y) * 18}deg`)
    card.style.setProperty('--ml-mx', `${(1 - x) * 100}%`)
    card.style.setProperty('--ml-my', `${y * 100}%`)
  }
  const untilt = (e: PointerEvent<HTMLDivElement>) => {
    const card = e.currentTarget.querySelector<HTMLElement>('.ml-tcard')
    card?.style.setProperty('--ml-rx', '0deg')
    card?.style.setProperty('--ml-ry', '0deg')
  }

  // 盤面只在牌變了才重算，送 AI、追問、存紀錄共用同一份
  const drawn = useMemo(() => (read && picks.length === 3 ? drawThree(seed, [picks[0], picks[1], picks[2]]) : null), [read, seed, picks])
  const facts = useMemo(() => (drawn ? tarotFacts(drawn) : null), [drawn])
  // 這次結果的 key（AI 解讀、追問、紀錄共用）：加上第幾回抽，重新抽到同樣的牌也是新的一次，不沿用舊解讀
  const resultKey = drawn ? `${round}-${seed}-${picks.join(',')}` : null
  const reading = drawn ? templateReading(drawn) : null
  // AI 解讀：吉凶沿用範本算出來的 tone；沒設網址時 ai.status 一律是 idle，直接顯示範本
  const ai = useAiReading(
    facts && reading ? { kind: 'tarot', question: clipQuestion(question), facts, tone: reading.tone, context: clipContext(context) } : null,
    resultKey ?? '',
  )
  // 解讀成功後可以接著問（換牌就清掉）
  const followup = useFollowup({
    kind: 'tarot',
    key: resultKey,
    facts,
    tone: reading?.tone ?? '平',
    question: clipQuestion(question),
    context: clipContext(context),
    reading: ai.status === 'ok' ? ai.reading : null,
  })

  // 翻完牌就存進紀錄（AI 回來後存 AI 的，沒 AI 存範本的一句話）；追問有變再更新
  const recordId = useSaveRecord({
    kind: 'tarot',
    key: resultKey,
    // 婉拒（問壽命、輕生念頭）不存：畫面不退範本，紀錄也不留範本的一句話
    ready: ai.status !== 'loading' && ai.status !== 'refused',
    question: clipQuestion(question),
    context: clipContext(context),
    title: drawn ? drawn.map((c) => `${c.card.zh} ${c.reversed ? '逆位' : '正位'}`).join('・') : '',
    level: reading?.tone ?? '',
    tone: reading?.tone ?? '平',
    facts,
    reading: ai.status === 'ok' ? ai.reading : null,
    verdict: reading?.verdict ?? '',
    followups: followup.entries.filter((e) => e.type === 'followup'),
  })

  return (
    <section className="ml-view ml-tarot" data-testid="ml-tarot" data-read={read} data-ai={ai.status} data-record={recordId ?? ''}>
      <div className="ml-tarot-board">
        <div className="ml-tarot-head">
          <div className="ml-tarot-subrow">
            <span className="ml-tarot-sub">The Three-Card Spread</span>
            <a className="ml-tarot-daily" href="#/daily" data-testid="ml-tarot-daily">看今日一牌</a>
          </div>
          <QuestionBar question={question} canEdit={picks.length === 0 && !busy} titleClass="ml-tarot-question" onCommit={commitQuestion} />
          {proxyUrl() !== '' && (
            <ContextField value={context} canEdit={picks.length === 0 && !busy} onChange={(v) => { setContext(v); updateSession({ context: v }) }} />
          )}
        </div>
        <div className="ml-ritual ml-tritual" data-testid="ml-tritual">
        {/* 裝飾圖單獨一層裁切，內容區不裁切，版面檢查才看得到字有沒有被切 */}
        <div className="ml-decor" aria-hidden="true">
          <Astrolabe />
          <span className="ml-tw ml-tw1" />
          <span className="ml-tw ml-tw2" />
          <span className="ml-tw ml-tw3" />
        </div>
        <div className="ml-slots">
          {SLOT_LABELS.map(([zh, en], i) => {
            const phase = phases[i]
            const slotCard = picks[i] === undefined ? null : deck[picks[i]]
            const card = slotCard ? CARDS[slotCard.index] : null
            return (
              <div className="ml-slot" key={zh} data-testid="ml-slot" data-card={(phase === 'flipped' || phase === 'revealed') && card ? card.zh : ''}>
                <div
                  className="ml-well"
                  data-filled={phase !== 'empty' && phase !== 'flying'}
                  ref={(el) => { wellRefs.current[i] = el }}
                  onPointerMove={tilt}
                  onPointerLeave={untilt}
                >
                  {slotCard && card && phase !== 'empty' && phase !== 'flying' && (
                    <div className={`ml-tcard${phase === 'flipped' || phase === 'revealed' ? ' ml-flipped' : ''}${phase === 'revealed' ? ' ml-revealed' : ''}`}>
                      <div className="ml-tcard-inner">
                        <div className="ml-cb"><img src={backSrc(art)} alt="" draggable={false} /></div>
                        <div className="ml-face">
                          <div className={`ml-face-art${slotCard.reversed ? ' ml-rev' : ''}`}>
                            <img src={faceSrc(card.index, art)} alt="" draggable={false} />
                            <span className="ml-fc-roman">{card.roman}</span>
                            <span className="ml-fc-text">
                              <span className="ml-fc-zh">{card.zh}</span>
                              <span className="ml-fc-en">{card.en}</span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                <div className="ml-slot-label">
                  <span className="ml-slot-zh">{zh}</span>
                  <span className="ml-slot-en">{en}</span>
                </div>
              </div>
            )
          })}
        </div>
        <div className="ml-tools">
          {read ? (
            <button type="button" className="ml-ghost" data-testid="ml-again" onClick={() => reset(freshSeed(question))}>重新抽</button>
          ) : (
            <button type="button" className="ml-ghost" data-testid="ml-shuffle" disabled={!question} onClick={shuffleDeck}>洗牌</button>
          )}
          <span className="ml-seed" data-testid="ml-seed">牌序 No. {pad(seed)}</span>
          <DeckSwitch />
        </div>
        {!read && <p className="ml-tarot-hint">{!question ? NEED_QUESTION : lifted !== null ? `再點一次確定抽這張・還要抽 ${3 - picks.length} 張` : picks.length === 0 ? '點牌堆任一張，抽三張' : `再抽 ${3 - picks.length} 張・點牌堆任一張`}</p>}
        <div
          className={`ml-fan${picks.length >= 3 || busy || !question ? ' ml-locked' : ''}`}
          data-testid="ml-fan"
          ref={fanRef}
          onScroll={syncOffset}
          style={{ '--ml-step': `${STEP}px`, '--ml-n': deck.length - 1 } as CSSProperties}
          hidden={read}
          role="group"
          aria-label="牌堆，點一張浮起，再點一次抽出"
        >
          <div className="ml-fan-span">
            <div className="ml-fan-stage" ref={stageRef}>
              {deck.map((_, k) => (
                <button
                  key={`${seed}-${k}`}
                  type="button"
                  className="ml-fan-card"
                  data-testid="ml-fan-card"
                  aria-label={`第 ${k + 1} 張牌`}
                  disabled={!question}
                  data-lifted={lifted === k}
                  aria-pressed={lifted === k}
                  style={{ '--ml-i': k, visibility: picks.includes(k) ? 'hidden' : 'visible' } as CSSProperties}
                  onClick={(e) => tapCard(k, e.currentTarget)}
                >
                  <span className="ml-cb"><img src={backSmSrc(art)} alt="" draggable={false} /></span>
                </button>
              ))}
            </div>
          </div>
        </div>
        </div>
      </div>
      {drawn && ai.status === 'loading' && <AiLoading />}
      {drawn && ai.status === 'ok' && (
        <FollowupPanel
          entries={followup.entries}
          status={followup.status}
          refusal={followup.refusal}
          canAsk
          questionInHeader
          suggestions={['現在那張再講細一點', '那我該怎麼做？', '要注意什麼？']}
          onSend={followup.send}
          onClear={followup.clear}
        />
      )}
      {drawn && ai.status === 'refused' && <AiRefusalView refusal={ai.refusal} />}
      {reading && ai.status === 'fail' && ai.limited && <AiLimitLine />}
      {reading && ai.status === 'fail' && <AiHelpLine />}
      {reading && (ai.status === 'idle' || ai.status === 'fail') && (
        <div className="ml-reading" data-testid="ml-reading">
          <div className="ml-verdict" data-testid="ml-verdict">
            <div className="ml-verdict-k">一句話</div>
            <div className="ml-verdict-v">{reading.verdict}</div>
          </div>
          <div className="ml-paras">
            {reading.paragraphs.map((p, k) => (
              <div className="ml-para" key={p.title} style={{ animationDelay: `${0.15 + k * 0.18}s` }}>
                <h2 className="ml-para-title">{p.title}</h2>
                <p className="ml-para-text">{p.text}。</p>
                <span className="ml-basis" data-testid="ml-basis">依據：{p.basis}</span>
              </div>
            ))}
          </div>
          <p className="ml-note">範例解讀，正式版由 AI 依牌義規則卡撰寫</p>
        </div>
      )}
      {drawn && proxyUrl() !== '' && <ComboPicker fromId={recordId} kind="tarot" />}
    </section>
  )
}
