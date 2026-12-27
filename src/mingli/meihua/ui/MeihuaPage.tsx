import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Solar } from 'lunar-javascript'
import './meihua.css'
import { burstAt, lightTrigrams, prefersReduced, setRealm } from '../../ui/fx'
import QuestionBar from '../../ui/QuestionBar'
import { session, updateSession } from '../../ui/session'
import { clipContext, clipQuestion, meihuaFacts, proxyUrl } from '../../ai'
import ContextField from '../../ui/ContextField'
import { Bagua } from '../../ui/Bagua'
import FollowupPanel from '../../ziwei/ui/FollowupPanel'
import { useFollowup } from '../../ui/useFollowup'
import { AiParagraphs, Basis, ResultAdvice, ResultFoot, ResultHead } from '../../ui/ResultParts'
import { IMAGES, bgOf } from '../../ui/images'
import { useAiReading } from '../../ui/useAiReading'
import { useSaveRecord } from '../../ui/useSaveRecord'
import { linePlain, mutualPlain, plainHeadline, plainParagraphs, relationPlain, seasonPlain, tiYongPlain } from '../plain'
import { castByNumbers, castByTime, lunarNumbersOf, templateReading } from '../engine'
import type { MeihuaResult } from '../engine'

type Way = 'time' | 'numbers'

const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥']
const YAO_NAMES = ['初', '二', '三', '四', '五', '上']
const ROW_KEYS = ['本卦', '互卦', '動爻', '變卦', '體用', '判'] as const

// 報數要 1～9999 的正整數
const parseNum = (s: string) => (/^\d{1,4}$/.test(s.trim()) && Number(s) >= 1 ? Number(s) : null)

// 時間起卦怎麼算的小字：農曆年支月日時，23 點起算隔天（與引擎一致）
function lunarLine(date: Date) {
  const base = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  if (date.getHours() >= 23) base.setDate(base.getDate() + 1)
  const lunar = Solar.fromYmdHms(base.getFullYear(), base.getMonth() + 1, base.getDate(), 12, 0, 0).getLunar()
  const month = `${lunar.getMonthInChinese()}月`.replace('闰', '閏').replace('腊', '臘')
  const { hourZhi } = lunarNumbersOf(date)
  return `${lunar.getYearInGanZhi()}年 ${month}${lunar.getDayInChinese()} ${ZHI[hourZhi - 1]}時`
}

// 六爻的 y 座標：由下往上，上下卦之間留一點空隙
const yaoY = (k: number) => 300 - k * 52 - (k > 2 ? 14 : 0)

interface Cast {
  res: MeihuaResult
  info: string
  // 起卦當下的時間；報數起卦也記（算季節用）
  at: Date
  key: number
}

// 結果頁三個卦（現在、過程、結果）的爻線：由上往下畫，會變的那一爻是紅色
function Lines({ lines, moving }: { lines: number[]; moving: number | null }) {
  return (
    <div className="ml-mres-hx" aria-hidden="true">
      {[...lines].map((v, k) => <i key={k} data-yang={v === 1} data-moving={k + 1 === moving} />).reverse()}
    </div>
  )
}
// 互卦：下面三爻取 2、3、4，上面三爻取 3、4、5
const mutualLines = (l: number[]) => [l[1], l[2], l[3], l[2], l[3], l[4]]

// 起卦時間寫成國曆＋農曆
const castTime = (d: Date) => {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 ${two(d.getHours())}:${two(d.getMinutes())}，農曆${lunarLine(d).split(' ').slice(1).join('').replace('冬月', '十一月').replace('臘月', '十二月')}`
}

// 動爻的爻辭跟後端同一份知識卡，用到才載入
async function loadLine(name: string, moving: number): Promise<string> {
  const [{ default: raw }, { parseCardsText }] = await Promise.all([
    import('../../../../functions/gemini-proxy/cards/meihua.txt?raw'),
    import('../../../../functions/gemini-proxy/cards-text.js'),
  ])
  const { cards } = parseCardsText(raw, 'meihua')
  const card = cards.find((c) => c.when.hexagram === name && c.when.line === moving)
  return card ? linePlain(card.text, moving) : ''
}

export default function MeihuaPage({ params }: { params: URLSearchParams }) {
  const [question, setQuestion] = useState(session.question)
  const [context, setContext] = useState(session.context)
  const pa = parseNum(params.get('a') ?? '')
  const pb = parseNum(params.get('b') ?? '')
  const direct = pa !== null && pb !== null

  const [way, setWay] = useState<Way>(direct ? 'numbers' : 'time')
  const [aStr, setAStr] = useState(direct ? String(pa) : '')
  const [bStr, setBStr] = useState(direct ? String(pb) : '')
  const [cast, setCast] = useState<Cast | null>(null)
  const [shown, setShown] = useState(0)
  const [read, setRead] = useState(false)
  const sealRef = useRef<HTMLSpanElement>(null)
  const timers = useRef<number[]>([])
  const castKey = useRef(0)
  // 網址 a、b 的自動起卦只在進頁面時觸發一次
  const autoRan = useRef(false)

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }
  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }

  const a = parseNum(aStr)
  const b = parseNum(bStr)
  const numsOk = a !== null && b !== null
  const numsMsg = numsOk ? '' : aStr.trim() === '' || bStr.trim() === '' ? '兩個數字都要填，1～9999 的整數' : '只能填 1～9999 的整數'

  // 起卦：六爻由下往上寫，寫完下卦亮下卦、寫完上卦亮上卦，右側逐行浮現
  const run = (res: MeihuaResult, info: string, at: Date) => {
    clearTimers()
    lightTrigrams([])
    setRead(false)
    castKey.current += 1
    setCast({ res, info, at, key: castKey.current })
    if (prefersReduced()) {
      lightTrigrams([res.lower, res.upper])
      setShown(ROW_KEYS.length)
      return
    }
    setShown(0)
    later(() => lightTrigrams([res.lower]), 1700)
    later(() => lightTrigrams([res.lower, res.upper]), 3300)
    ROW_KEYS.forEach((_, k) => later(() => setShown(k + 1), 3400 + k * 380))
    later(() => sealRef.current && burstAt(sealRef.current), 3400 + ROW_KEYS.length * 380 + 80)
  }

  // 重新起卦：先清掉卦象、解讀與 AI 結果，回到起卦前的畫面（這時可以改問題）
  const resetCast = () => {
    clearTimers()
    lightTrigrams([])
    setCast(null)
    setShown(0)
    setRead(false)
    window.scrollTo(0, 0)
  }

  // 起卦時間：網址帶 t 就用它（測試、分享固定結果），否則用現在；報數起卦也拿它算季節旺衰
  const castDate = () => {
    const t = params.get('t')
    const given = t ? new Date(t) : null
    return given && !Number.isNaN(given.getTime()) ? given : new Date()
  }

  const doCast = (btn?: Element) => {
    if (btn) burstAt(btn)
    if (!question) return
    if (way === 'numbers') {
      if (a === null || b === null) return
      const at = castDate()
      run(castByNumbers(a, b, { at }), `報數 ${a}、${b}`, at)
      return
    }
    const date = castDate()
    run(castByTime(date), lunarLine(date), date)
  }

  useEffect(() => {
    setRealm('east')
    return () => {
      clearTimers()
      lightTrigrams([])
      // StrictMode 會重掛一次，要讓自動起卦能重跑
      autoRan.current = false
    }
  }, [])

  // 網址帶 a、b 時有問題就直接起卦（沒問題要等填完）；之後不再自動觸發
  useEffect(() => {
    if (question && pa !== null && pb !== null && !autoRan.current) {
      autoRan.current = true
      const at = castDate()
      run(castByNumbers(pa, pb, { at }), `報數 ${pa}、${pb}`, at)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question])

  const res = cast?.res ?? null
  const [line, setLine] = useState({ key: 0, text: '' })
  const wantLine = read ? cast : null
  useEffect(() => {
    if (!wantLine) return
    let alive = true
    loadLine(wantLine.res.name, wantLine.res.moving).then((text) => { if (alive) setLine({ key: wantLine.key, text }) })
    return () => { alive = false }
  }, [wantLine])
  const reading = res ? templateReading(res) : null
  // 送 AI、追問、存紀錄共用同一份盤面
  const facts = useMemo(() => (res ? meihuaFacts(res) : null), [res])
  // AI 解讀：按「看解讀」才送；吉凶沿用範本算出來的 tone
  const ai = useAiReading(
    facts && reading && read ? { kind: 'meihua', question: clipQuestion(question), facts, tone: reading.tone, context: clipContext(context) } : null,
    String(cast?.key ?? 0),
  )
  // 解讀成功後可以接著問（重新起卦就清掉）
  const followup = useFollowup({
    kind: 'meihua',
    key: res ? String(cast?.key ?? 0) : null,
    facts,
    tone: reading?.tone ?? '平',
    question: clipQuestion(question),
    context: clipContext(context),
    reading: ai.status === 'ok' ? ai.reading : null,
  })
  // 看了解讀就存進紀錄（AI 回來後存 AI 的，沒 AI 存範本的一句話）；追問有變再更新
  const recordId = useSaveRecord({
    kind: 'meihua',
    key: res && read ? String(cast?.key ?? 0) : null,
    // 婉拒（問壽命、輕生念頭）不存：畫面不退範本，紀錄也不留範本的一句話
    ready: ai.status !== 'loading' && ai.status !== 'refused',
    question: clipQuestion(question),
    context: clipContext(context),
    title: res ? `${res.name} → ${res.changed.name}` : '',
    level: res?.level ?? '',
    tone: reading?.tone ?? '平',
    facts,
    reading: ai.status === 'ok' ? ai.reading : null,
    verdict: reading?.verdict ?? '',
    followups: followup.entries.filter((e) => e.type === 'followup'),
  })
  const tpl = ai.status === 'idle' || ai.status === 'fail'
  const instant = prefersReduced()
  const complete = shown >= ROW_KEYS.length

  const rows: [string, ReactNode][] = res && reading
    ? [
        ['本卦', res.name],
        ['互卦', res.mutual.name],
        ['動爻', `${YAO_NAMES[res.moving - 1]}爻`],
        ['變卦', res.changed.name],
        ['體用', (
          <>
            <span className="ml-nb">{`體${res.ti}${res.tiElement}・用${res.yong}${res.yongElement}`}</span>{' '}
            <span className="ml-nb">{relationPlain(res).split('，')[0]}</span>
          </>
        )],
      ]
    : []

  const toRead = () => {
    setRead(true)
    window.scrollTo(0, 0)
  }

  return (
    <section className="ml-v ml-meihua" data-testid="ml-meihua" data-read={read} data-record={recordId ?? ''}>
      <div className="ml-mboard" hidden={read}>
        <div className="ml-mhead">
          <QuestionBar
            question={question}
            canEdit={!cast}
            titleClass="ml-v-h1 ml-mh-question"
            onCommit={(q) => { updateSession({ question: q }); setQuestion(q) }}
          />
          {proxyUrl() !== '' && (
            <ContextField value={context} canEdit={!cast} onChange={(v) => { setContext(v); updateSession({ context: v }) }} />
          )}
        </div>
        <div className="ml-ritual ml-mritual" data-testid="ml-mritual">
        {/* 裝飾圖單獨一層裁切，內容區不裁切，版面檢查才看得到字有沒有被切 */}
        <div className="ml-decor" aria-hidden="true"><Bagua /></div>
        <div className="ml-v-sg ml-how" role="group" aria-label="起卦方式">
          <button type="button" data-testid="ml-method-time" aria-pressed={way === 'time'} onClick={() => setWay('time')}>時間起卦</button>
          <button type="button" data-testid="ml-method-numbers" aria-pressed={way === 'numbers'} onClick={() => setWay('numbers')}>報數起卦</button>
        </div>
        {way === 'numbers' && (
          <div className="ml-nums">
            <label className="ml-num">
              <span className="ml-num-k">第一個數</span>
              <input data-testid="ml-num-a" type="text" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="1～9999" value={aStr} onChange={(e) => setAStr(e.target.value)} />
            </label>
            <label className="ml-num">
              <span className="ml-num-k">第二個數</span>
              <input data-testid="ml-num-b" type="text" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="1～9999" value={bStr} onChange={(e) => setBStr(e.target.value)} />
            </label>
            {!numsOk && <p className="ml-num-msg" data-testid="ml-num-msg" role="status">{numsMsg}</p>}
          </div>
        )}
        <div className="ml-hexwrap">
          <div className="ml-hex" data-testid="ml-hex">
            {res && !instant && <span className="ml-mink" key={cast!.key} aria-hidden="true" />}
            <svg viewBox="0 0 300 330" role="img" aria-label={res ? `${res.name}卦象` : '尚未起卦'}>
              {!res && [0, 1, 2, 3, 4, 5].map((k) => (
                <path key={k} className="ml-yao-ghost" d={`M30 ${yaoY(k)} L270 ${yaoY(k)}`} />
              ))}
              {res && (
                <g key={cast!.key}>
                  {res.lines.flatMap((v, k) => {
                    const y = yaoY(k)
                    const segs = v ? [[30, 270]] : [[30, 128], [172, 270]]
                    return segs.map(([x1, x2], s) => (
                      <path
                        key={`${k}-${s}`}
                        data-testid="ml-yao"
                        className={`ml-yao${k === res.moving - 1 ? ' ml-moving' : ''}${instant ? '' : ' ml-draw'}`}
                        d={`M${x1} ${y} C ${x1 + (x2 - x1) * 0.3} ${y - 3}, ${x1 + (x2 - x1) * 0.7} ${y + 3}, ${x2} ${y}`}
                        style={instant ? { strokeDashoffset: 0 } : { animationDelay: `${k * 0.55 + s * 0.22}s` }}
                      />
                    ))
                  })}
                </g>
              )}
            </svg>
          </div>
          <div className="ml-gua">
            {!res && <p className="ml-gua-hint">把想問的事在心裡默念一遍，再按起卦；六爻會由下往上一筆一筆寫出來</p>}
            {rows.map(([k, v], i) => (
              <div className="ml-gua-row" data-testid="ml-gua-row" data-k={k} data-on={shown > i} key={k}>
                <span className="ml-gua-k">{k}</span>
                <span className={`ml-gua-v${k === '體用' ? ' ml-gua-v-sm' : ''}${k === '動爻' ? ' ml-gua-v-mid' : ''}`}>
                  {/* 逐字寫出：純文字才拆字（體用那行是排版元件照原樣）；減少動態時全站動畫歸零直接顯示 */}
                  {typeof v === 'string' ? [...v].map((c, j) => <span className="ml-ch" key={j} style={{ animationDelay: `${j * 0.045}s` }}>{c}</span>) : v}
                </span>
              </div>
            ))}
            {res && (
              <div className="ml-gua-row" data-testid="ml-gua-row" data-k="判" data-on={shown > 5}>
                <span className="ml-gua-k">判</span>
                <span className="ml-seal" data-testid="ml-seal" data-len={res.level.length} ref={sealRef} aria-label={`判斷：${res.level}`}>{res.level}</span>
                <span className="ml-gua-trend" data-testid="ml-trend">
                  {/* 走勢在逗號後分兩段，窄螢幕可以換行（逗號不能放行首，要留在前一段尾巴） */}
                  <span>{res.trend.split('，').map((x, i, all) => <span className="ml-nb" key={i}>{i < all.length - 1 ? `${x}，` : x}</span>)}</span>
                  {res.season && <span className="ml-nb ml-gua-qi">{`${res.season}・體${res.ti}${res.tiElement}${res.tiQi}`}</span>}
                </span>
              </div>
            )}
          </div>
        </div>
        {cast && <p className="ml-cast-info" data-testid="ml-cast-info">{cast.info}</p>}
        <div className="ml-mtools">
          <button
            type="button"
            className={cast ? 'ml-v-ol' : 'ml-v-btn ml-cta'}
            data-testid="ml-cast"
            disabled={!cast && (!question || (way === 'numbers' && !numsOk))}
            onClick={(e) => (cast ? resetCast() : doCast(e.currentTarget))}
          >
            {cast ? '重新起卦' : '起卦'}
          </button>
          {cast && complete && !read && (
            <button type="button" className="ml-v-btn ml-cta" data-testid="ml-to-reading" onClick={toRead}>看解讀</button>
          )}
        </div>
        </div>
      </div>

      {cast && res && reading && read && (
        <div className="ml-res ml-mres" data-testid={tpl ? 'ml-reading' : undefined}>
          <div className="ml-mres-bg" style={bgOf(IMAGES.meihuaBg)} aria-hidden="true" />
          <div className="ml-mres-top">
            <ResultHead question={question} context={clipContext(context)} ai={ai} verdict={plainHeadline(res)}>
              <p className="ml-mres-tr"><em data-testid="ml-res-level" data-good={res.tone === '吉'}>{res.level}</em>{res.trend}</p>
            </ResultHead>
            <ResultAdvice text={ai.status === 'ok' ? ai.reading.advice : undefined} />
            <div className="ml-mres-gua">
              <div className="ml-mres-gs">
                {([['現在', res.name, '本卦', res.lines, res.moving], ['過程', res.mutual.name, '互卦', mutualLines(res.lines), null], ['結果', res.changed.name, '變卦', res.lines.map((v, k) => (k + 1 === res.moving ? 1 - v : v)), res.moving]] as const).map(([when, name, kind, lines, moving]) => (
                  <div key={kind} data-testid="ml-res-gua" data-k={kind}>
                    <small className="ml-v-gd">{when}</small>
                    <Lines lines={[...lines]} moving={moving} />
                    <h3>{name}</h3>
                    <p className="ml-v-mu">{kind}</p>
                  </div>
                ))}
              </div>
              <p className="ml-mres-nt">紅色是會變的那一爻，它一動，現在就變成結果。</p>
            </div>
          </div>
          {ai.status === 'ok' && <AiParagraphs reading={ai.reading} />}
          {tpl && (
            <>
              <div className="ml-res-ps ml-mres-ps">
                {plainParagraphs(res).map((p) => (
                  <section className="ml-res-p" key={p.title}>
                    <h2 className="ml-v-h2">{p.title}</h2>
                    <p>{p.text}</p>
                    <Basis text={p.basis} />
                  </section>
                ))}
              </div>
              <p className="ml-note">範例解讀，正式版由 AI 依卦義規則卡撰寫</p>
            </>
          )}
          <h2 className="ml-v-h2 ml-mres-dh">卦的細節</h2>
          <dl className="ml-mres-dt" data-testid="ml-res-detail">
            <div><dt>起卦時間</dt><dd>{castTime(cast.at)}{cast.info.startsWith('報數') && `，用${cast.info}起卦`}</dd></div>
            <div><dt>互卦</dt><dd>{mutualPlain(res)}</dd></div>
            <div><dt>體用</dt><dd>{tiYongPlain(res)}</dd></div>
            <div><dt>動爻</dt><dd>{line.key === cast.key && line.text ? line.text : `${YAO_NAMES[res.moving - 1]}爻`}</dd></div>
            {seasonPlain(res) && <div><dt>時令</dt><dd>{seasonPlain(res)}</dd></div>}
          </dl>
          <button type="button" className="ml-v-link ml-back-hex" data-testid="ml-back-hex" onClick={() => { setRead(false); window.scrollTo(0, 0) }}>返回卦象</button>
          {ai.status === 'ok' && (
            <FollowupPanel
              entries={followup.entries}
              status={followup.status}
              refusal={followup.refusal}
              canAsk
              inline
              placeholder="接著這一題問"
              suggestions={['動爻在說什麼？', '那我該怎麼做？', '要注意什麼？']}
              onSend={followup.send}
              onClear={followup.clear}
            />
          )}
          <ResultFoot kind="meihua" ai={ai} recordId={recordId} againText="重新起卦" onAgain={resetCast} />
        </div>
      )}
    </section>
  )
}
