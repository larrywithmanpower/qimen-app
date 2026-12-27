import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './home.css'
import { setRealm } from './fx'
import { goTo } from './route'
import { session, updateSession, type Method } from './session'
import { NEED_QUESTION } from './QuestionBar'
import { loadRecords } from '../storage/records'
import { dueList } from '../storage/accuracy'
import { taiwanDate } from './dateMath'
import { almanacOf } from './almanac'
import { taipeiYmd } from './today'
import type { ReadingRecord } from '../storage/records'
import { readSide, saveSide, type Side } from './side'

// 2026-11-30 首頁 v2：上方「墨・東方／星・西方」切換，墨＝神明主題報告＋梅花紫微，星＝今日一牌＋星座＋塔羅

type Worry = { label: string; method: Method; question: string }
// 煩惱字卡：點了只帶入問題、標推薦方法（墨 6 個、星 4 個，「不知道問什麼」兩邊都有）
const WORRIES: Record<Side, Worry[]> = {
  ink: [
    { label: '工作', method: 'meihua', question: '工作上這件事接下來會怎樣？' },
    { label: '錢', method: 'meihua', question: '最近的財運要注意什麼？' },
    { label: '我自己', method: 'ziwei', question: '' },
    { label: '該不該換工作？', method: 'meihua', question: '我該不該換工作？' },
    { label: '今年運勢', method: 'ziwei', question: '今年整體運勢如何？' },
    { label: '不知道問什麼', method: 'tarot', question: '最近我最該注意的是什麼？' },
  ],
  star: [
    { label: '感情', method: 'tarot', question: '我的感情接下來會怎麼走？' },
    { label: '人際', method: 'tarot', question: '我跟身邊的人，關係要怎麼調整？' },
    { label: '他還喜歡我嗎？', method: 'tarot', question: '他現在對我是什麼想法？' },
    { label: '不知道問什麼', method: 'tarot', question: '最近我最該注意的是什麼？' },
  ],
}

const METHOD_NAME: Record<Method, string> = { meihua: '梅花易數', ziwei: '紫微斗數', tarot: '塔羅' }

const GODS = [
  { id: 'yuelao', chip: '月老・感情', title: '今年的感情運', desc: '用你的紫微命盤，看今年會遇到什麼樣的人、感情怎麼走。', cta: '免費看我的感情運', img: '/mingli/home/yuelao.webp', alt: '月老' },
  { id: 'caishen', chip: '財神・財運', title: '今年的財運', desc: '看你靠什麼賺錢、今年哪幾個月要守住荷包。', cta: '免費看我的財運', img: '/mingli/home/caishen.webp', alt: '財神' },
]
const COMING = [
  { name: '文昌', sub: '事業與考試', img: '/mingli/east/wenchang.webp' },
  { name: '孟婆', sub: '放下一段過去', img: '/mingli/east/mengpo.webp' },
  { name: '和合二仙', sub: '合不合得來', img: '/mingli/east/hehe.webp' },
]

const TAROT_CARDS = [
  { title: '他還喜歡我嗎？', sub: '三張牌・你、他、你們', question: '他現在對我是什麼想法？', img: '/mingli/tarot-star/major-06.webp', pos: 'center 28%' },
  { title: '隨手抽一張', sub: '三張牌・給現在的你', question: '最近我最該注意的是什麼？', img: '/mingli/tarot-star/major-17.webp', pos: 'center 30%' },
  { title: '跟身邊的人怎麼相處？', sub: '三張牌・關係', question: '我跟身邊的人，關係要怎麼調整？', img: '/mingli/tarot-star/cups-03.webp', pos: 'center 30%' },
]

// 12 星座擬人頭像（11-30 Boss 定稿，原圖在 tmp-art/zodiac/）
const ZODIAC = [['aries', '牡羊'], ['taurus', '金牛'], ['gemini', '雙子'], ['cancer', '巨蟹'], ['leo', '獅子'], ['virgo', '處女'], ['libra', '天秤'], ['scorpio', '天蠍'], ['sagittarius', '射手'], ['capricorn', '摩羯'], ['aquarius', '水瓶'], ['pisces', '雙魚']]

// 墨那面的金粉：固定亂數，慢慢往上飄
const DUST = Array.from({ length: 22 }, (_, i) => {
  const r = (n: number) => { const x = Math.sin(i * 7.31 + n * 41.7) * 24634.6345; return x - Math.floor(x) }
  return { x: r(1) * 100, y: 30 + r(2) * 70, s: [1.6, 2.2, 3][Math.floor(r(3) * 3)], t: 9 + r(4) * 8, w: -r(5) * 14 }
})

const KIND_NAME: Record<ReadingRecord['kind'], string> = { meihua: '梅花易數', tarot: '塔羅', combo: '合併解讀' }
// 幾天前（照台灣日期算）
const daysAgo = (at: number) => {
  const day = (t: Date) => { const [y, m, d] = taipeiYmd(t); return Date.UTC(y, m - 1, d) / 86400000 }
  const n = day(new Date()) - day(new Date(at))
  return n <= 0 ? '今天' : n === 1 ? '昨天' : `${n} 天前`
}

// 星空的星點：固定亂數，每次打開位置一樣
const STARS = Array.from({ length: 64 }, (_, i) => {
  const r = (n: number) => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x) }
  return { x: r(1) * 100, y: r(2) * 100, s: [1.2, 1.6, 2, 2.6, 3.2][Math.floor(r(3) * 5)], d: 0.25 + r(4) * 0.7, gold: r(5) > 0.7 }
})

// 背景：墨底上放兩塊墨跡，切到星＝星色墨跡從「星」鈕暈開、星星逐顆亮；切回墨＝墨色墨跡從「墨」鈕暈開蓋掉星空
function SideSky({ side, origin, still }: { side: Side; origin: { x: number; y: number; big: number }; still: boolean }) {
  const style = { '--ox': `${origin.x}px`, '--oy': `${origin.y}px`, '--big': origin.big } as CSSProperties
  return (
    <div className="ml-hm-sky" data-side={side} data-still={still || undefined} style={style} aria-hidden="true">
      <span className="ml-hm-blot ml-hm-rim" />
      <span className="ml-hm-blot ml-hm-blot-star" />
      <span className="ml-hm-glow-star" />
      <span className="ml-hm-stars">
        {STARS.map((s, i) => (
          <i key={i} data-gold={s.gold || undefined} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, '--d': `${s.d}s` } as CSSProperties} />
        ))}
      </span>
      <span className="ml-hm-blot ml-hm-blot-ink" />
      <span className="ml-hm-glow-ink" />
      <span className="ml-hm-mist" />
      <span className="ml-hm-dust">
        {DUST.map((d, i) => (
          <i key={i} style={{ left: `${d.x}%`, top: `${d.y}%`, width: d.s, height: d.s, '--t': `${d.t}s`, '--w': `${d.w}s` } as CSSProperties} />
        ))}
      </span>
    </div>
  )
}

export default function Home() {
  const [side, setSide] = useState<Side>(readSide)
  // 平常只放目前那一面；切換時兩面都放上去、從原本那面滑到新的那面，跑完再拿掉另一面
  const [pos, setPos] = useState<Side>(side)
  const [moving, setMoving] = useState(false)
  // 兩面先停在原本那面（不開動畫），下一格才打開動畫滑過去；否則西切東會直接跳過去
  const [anim, setAnim] = useState(false)
  const [still, setStill] = useState(true)
  const [origin, setOrigin] = useState({ x: 0, y: 0, big: 40 })
  const [question, setQuestion] = useState(session.question)
  const [rec, setRec] = useState<Method | null>(null)
  const [needQ, setNeedQ] = useState(false)
  const [soon, setSoon] = useState<string | null>(null)
  const [dot, setDot] = useState(0)
  const inputRefs = { ink: useRef<HTMLInputElement>(null), star: useRef<HTMLInputElement>(null) }
  const btnRefs = { ink: useRef<HTMLButtonElement>(null), star: useRef<HTMLButtonElement>(null) }
  const timer = useRef(0)

  useEffect(() => { setRealm('home') }, [])
  // 星那面要讓頂部列、底部分頁一起變深夜藍：在 html 標記目前是哪一面，離開首頁就拿掉
  useEffect(() => {
    document.documentElement.dataset.mlSide = side
    return () => { delete document.documentElement.dataset.mlSide }
  }, [side])
  // 開頁時把墨跡的起點放在目前那一面的按鈕上
  useEffect(() => {
    const el = btnRefs[side].current
    if (el) setOrigin(originOf(el))
    return () => window.clearTimeout(timer.current)
    // 只在第一次開頁時量
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [due, setDue] = useState(0)
  const [last, setLast] = useState<ReadingRecord | null>(null)
  const [alm] = useState(() => almanacOf())
  // 黃曆動畫：每次進首頁、捲到看得見時播（宜忌逐字寫出，最後蓋印：黃道「吉」、黑道「平」）
  // 要等真的進畫面才播：手機上黃曆在第一屏下面，一打開就播會在看不到的地方播完
  const almRef = useRef<HTMLElement>(null)
  const [almOn, setAlmOn] = useState(false)
  useEffect(() => {
    const el = almRef.current
    if (!el || almOn) return
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return
      setAlmOn(true)
      io.disconnect()
    }, { threshold: 0.6 }) // 黃曆露出六成以上才播：手機只露頂端一小截不算；電腦一打開就整張看得到，直接播
    io.observe(el)
    return () => io.disconnect()
  }, [almOn, side])
  useEffect(() => {
    let alive = true
    loadRecords().then((list) => {
      if (!alive) return
      setDue(dueList(list, taiwanDate()).length)
      setLast(list.reduce<ReadingRecord | null>((a, r) => (!a || r.at > a.at ? r : a), null))
    })
    return () => { alive = false }
  }, [])

  const switchTo = (next: Side) => {
    if (next === side) return
    const el = btnRefs[next].current
    if (el) setOrigin(originOf(el))
    setStill(false)
    setMoving(true)
    setAnim(false)
    setSide(next)
    saveSide(next)
    setSoon(null)
    // 先讓兩面都排好、停在原本那面，下一格才開始滑
    requestAnimationFrame(() => requestAnimationFrame(() => { setAnim(true); setPos(next) }))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { setMoving(false); setAnim(false) }, 950)
  }

  const fill = (w: Worry) => {
    setQuestion(w.question)
    setRec(w.method)
    setNeedQ(false)
    inputRefs[side].current?.focus()
  }

  const go = (method: Method, q = question.trim()) => {
    // 梅花、塔羅一定要有問題；紫微問題可空
    if (!q && method !== 'ziwei') {
      setNeedQ(true)
      inputRefs[side].current?.focus()
      return
    }
    updateSession({ method, question: q })
    goTo(`/${method}`)
  }
  // 「幫我挑方法」：點過字卡就用推薦的方法，沒點過就用這一面的主方法
  const pick = () => go(rec ?? (side === 'star' ? 'tarot' : 'meihua'))

  const pageProps = (s: Side) => ({
    className: `ml-hm-pg ml-hm-${s}`,
    'aria-label': s === 'ink' ? '墨・東方' : '星・西方',
    'aria-hidden': side !== s || undefined,
    inert: side !== s || undefined,
    'data-off': (!moving && side !== s) || undefined,
  })
  const tid = (s: Side, id: string) => (side === s ? id : undefined)

  const ask = (s: Side) => (
    <section className="ml-hm-ask" aria-label="問一件事">
      <h2 className="ml-hm-title">有事放不下，<span>就來問一問。</span></h2>
      <div className="ml-hm-row">
        <input
          ref={inputRefs[s]}
          className="ml-hm-input"
          data-testid={tid(s, 'ml-question')}
          aria-label="你想問的事"
          placeholder="寫下你想問的事，例：這週的企劃會過嗎？"
          autoComplete="off"
          maxLength={200}
          value={question}
          onChange={(e) => { setQuestion(e.target.value); setNeedQ(false) }}
        />
        <button type="button" className="ml-hm-pick" data-testid={tid(s, 'ml-pick')} onClick={pick}>幫我挑方法</button>
      </div>
      {needQ && side === s && <p className="ml-hm-need" data-testid="ml-home-need" role="status">{NEED_QUESTION}</p>}
      <div className="ml-hm-wor">
        {WORRIES[s].map((w) => (
          <button key={w.label} type="button" className="ml-hm-chip" data-testid={tid(s, 'ml-worry')} onClick={() => fill(w)}>{w.label}</button>
        ))}
      </div>
      <p className="ml-hm-hint" data-testid={tid(s, 'ml-home-hint')}>
        {rec ? `推薦用${METHOD_NAME[rec]}，按「幫我挑方法」就開始。` : s === 'ink' ? '點上面的煩惱會推薦合適的方法；直接按就用梅花易數。每段解讀都附依據。' : '點上面的煩惱會推薦合適的方法；直接按就用塔羅。每段解讀都附依據。'}
      </p>
    </section>
  )

  const dueLink = (s: Side) => due > 0 && (
    <a className="ml-hm-due" href="#/accuracy" data-testid={tid(s, 'ml-home-due')}>
      <span>有 {due} 個預測到期了，回來對答案</span><em>去對答案 ›</em>
    </a>
  )

  // 上次問的事：最近一筆紀錄，點了到紀錄頁（最新的在最上面）
  const lastCard = (s: Side) => last && (
    <a className="ml-hm-last" href="#/records" data-testid={tid(s, 'ml-home-last')}>
      <span className="ml-hm-last-k">上次問的事・{daysAgo(last.at)}・{KIND_NAME[last.kind]}</span>
      <b>{last.kind === 'combo' && last.combo ? last.combo.tarotQuestion : last.question}</b>
      <span className="ml-hm-last-v">{last.reading?.verdict ?? last.verdict}</span>
      <em>看紀錄 ›</em>
    </a>
  )

  const mcard = (s: Side, m: Method, img: string, desc: string) => (
    <button type="button" className="ml-hm-mcard" data-testid={tid(s, `ml-go-${m}`)} data-rec={rec === m || undefined} onClick={() => go(m)}>
      <span className="ml-hm-mimg" aria-hidden="true"><img src={img} alt="" loading="lazy" /></span>
      <b>{METHOD_NAME[m]}{rec === m && <span className="ml-hm-rec">推薦</span>}</b>
      <span>{desc}</span>
    </button>
  )

  return (
    <section className="ml-view ml-hm" data-testid="ml-home" data-side={side}>
      <SideSky side={side} origin={origin} still={still} />
      <div className="ml-hm-sw" role="radiogroup" aria-label="切換東方或西方">
        <span className="ml-hm-thumb" aria-hidden="true" />
        <button ref={btnRefs.ink} type="button" role="radio" aria-checked={side === 'ink'} data-testid="ml-side-ink" onClick={() => switchTo('ink')}>墨・東方</button>
        <button ref={btnRefs.star} type="button" role="radio" aria-checked={side === 'star'} data-testid="ml-side-star" onClick={() => switchTo('star')}>星・西方</button>
      </div>

      <div className="ml-hm-vp">
        <div className="ml-hm-track" data-pos={pos} data-moving={moving || undefined} data-anim={anim || undefined}>
          <section {...pageProps('ink')}>
            <span className="ml-hm-kicker">神明主題報告・免費</span>
            <div className="ml-hm-rail ml-hm-hero" data-ml-marquee onScroll={(e) => {
              const el = e.currentTarget
              setDot(Math.min(2, Math.round(el.scrollLeft / Math.max(1, (el.scrollWidth - el.clientWidth) / 2))))
            }}>
              {GODS.map((g) => (
                <button key={g.id} type="button" className="ml-hm-poster" data-testid={tid('ink', `ml-god-${g.id}`)} onClick={() => setSoon(g.id)}>
                  <img src={g.img} alt={g.alt} />
                  <span className="ml-hm-shade" aria-hidden="true" />
                  <span className="ml-hm-ptxt">
                    <span className="ml-hm-pchip">{g.chip}</span>
                    <span className="ml-hm-ptitle">{g.title}</span>
                    <span className="ml-hm-pdesc">{g.desc}</span>
                    <span className="ml-hm-cta">{g.cta}</span>
                  </span>
                </button>
              ))}
              <div className="ml-hm-more">
                <span className="ml-hm-mk">陸續登場</span>
                {COMING.map((c) => (
                  <div key={c.name} className="ml-hm-mi">
                    <img className="ml-hm-mav" src={c.img} alt="" loading="lazy" />
                    <span><b>{c.name}</b>{c.sub}</span>
                  </div>
                ))}
                <span className="ml-hm-mn"><span className="ml-hm-mn-short">更多神明，陸續登場</span><span className="ml-hm-mn-long">更多神明，一位一位上線</span></span>
              </div>
            </div>
            <div className="ml-hm-dots" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} data-on={dot === i || undefined} />)}</div>
            {soon && (
              <p className="ml-hm-soon" role="status" data-testid="ml-god-soon">
                {GODS.find((g) => g.id === soon)!.chip.split('・')[0]}的「{GODS.find((g) => g.id === soon)!.title}」正在準備，很快就上線。
              </p>
            )}
            <section className="ml-hm-alm" aria-label="今日黃曆" data-testid={tid('ink', 'ml-home-almanac')} ref={almRef} data-intro={almOn ? 'full' : undefined} data-wait={almOn ? undefined : 'full'}>
              {/* 印章寫當天的十二建星；黃道朱紅、黑道墨色 */}
              <span className="ml-hm-alm-mark">
                <span className="ml-hm-alm-seal" aria-hidden="true" data-luck={alm.luck} data-testid={tid('ink', 'ml-alm-seal')}>{alm.zhiXing}</span>
                <span className="ml-hm-alm-mark-k">{alm.zhiXing}日</span>
              </span>
              <div className="ml-hm-alm-head">
                <span className="ml-hm-kicker">今日黃曆</span>
                <b className="ml-hm-alm-day">{alm.lunar}</b>
                <span className="ml-hm-alm-gz">{alm.ganzhi}</span>
                <span className="ml-hm-alm-luck" data-luck={alm.luck}>{alm.tianShen}・{alm.luck}</span>
              </div>
              <div className="ml-hm-alm-yj">
                <p><span className="ml-hm-alm-tag">宜</span>{alm.yi.slice(0, 6).map((t, i) => <span key={t} style={{ '--i': i } as CSSProperties}>{t}</span>)}{alm.yiNote && <em>（{alm.yiNote}）</em>}</p>
                <p><span className="ml-hm-alm-tag" data-ji="">忌</span>{alm.ji.slice(0, 5).map((t, i) => <span key={t} style={{ '--i': i + 6 } as CSSProperties}>{t}</span>)}</p>
                <p className="ml-hm-alm-src">依傳統擇日（協紀辨方書）推算，各家農民曆可能略有出入。</p>
              </div>
              <dl className="ml-hm-alm-pos">
                <div><dt>財神</dt><dd>{alm.cai}</dd></div>
                <div><dt>喜神</dt><dd>{alm.xi}</dd></div>
                <div><dt>沖煞</dt><dd>{alm.chong}・{alm.sha}</dd></div>
              </dl>
            </section>
            <div className="ml-hm-lower">
              <div className="ml-hm-a-due">{dueLink('ink')}</div>
              <div className="ml-hm-a-ask">{ask('ink')}{lastCard('ink')}</div>
              <section className="ml-hm-a-methods" aria-label="東方的方法">
                <h2 className="ml-hm-sh">東方的方法</h2>
                <div className="ml-hm-duo">
                  {mcard('ink', 'meihua', '/mingli/east/meihua.webp', '一件事接下來會怎樣，按一下就起卦')}
                  {mcard('ink', 'ziwei', '/mingli/east/ziwei.webp', '排出命盤，十二宮看人生各面向')}
                  <a className="ml-hm-mcard ml-hm-mcard-row" href="#/bazi" data-testid={tid('ink', 'ml-go-bazi')}>
                    <span className="ml-hm-mimg" aria-hidden="true"><img src="/mingli/east/bazi.webp" alt="" loading="lazy" /></span>
                    <b>四柱八字</b>
                    <span>排出四柱和大運，用白話說給你聽</span>
                  </a>
                </div>
              </section>
            </div>
          </section>

          {moving && <div className="ml-hm-seam" aria-hidden="true" />}

          <section {...pageProps('star')}>
            <span className="ml-hm-kicker">今天的星象</span>
            <div className="ml-hm-upper">
              <a className="ml-hm-today" href="#/daily" data-testid={tid('star', 'ml-door-daily')}>
                <span className="ml-hm-tinfo">
                  <span className="ml-hm-ttitle">今日一牌</span>
                  <span className="ml-hm-tdesc">每天一張，看今天該注意什麼。<span className="ml-hm-wide">隔天換一張，紀錄會留在你的裝置。</span></span>
                  <span className="ml-hm-cta ml-hm-cta-star">翻開今天的牌</span>
                </span>
                <img src="/mingli/tarot-star/back.webp" alt="今日一牌的牌背" />
              </a>
              <section className="ml-hm-zbox" aria-label="今日星座運勢">
                <h2 className="ml-hm-sh">今日星座運勢</h2>
                <div className="ml-hm-zgrid">
                  {ZODIAC.map((z, i) => (
                    <a key={z[0]} className="ml-hm-z" href={`#/horoscope?sign=${z[0]}`} data-testid={`ml-home-zodiac-${z[0]}`} style={{ '--i': i } as CSSProperties}><img src={`/mingli/zodiac/${z[0]}.webp`} alt="" loading="lazy" />{z[1]}</a>
                  ))}
                </div>
              </section>
            </div>
            <section className="ml-hm-tarot" aria-label="塔羅">
              <h2 className="ml-hm-sh">用塔羅問</h2>
              <div className="ml-hm-rail ml-hm-tgrid" data-ml-marquee>
                {TAROT_CARDS.map((c) => (
                  <button key={c.title} type="button" className="ml-hm-tcard" data-testid={tid('star', 'ml-tarot-theme')} onClick={() => go('tarot', c.question)}>
                    <img src={c.img} alt="" style={{ objectPosition: c.pos }} />
                    <span className="ml-hm-shade" aria-hidden="true" />
                    <span className="ml-hm-ttxt"><b>{c.title}</b><span>{c.sub}</span></span>
                  </button>
                ))}
              </div>
            </section>
            <div className="ml-hm-lower">
              <div className="ml-hm-a-due ml-hm-wide-only">{dueLink('star')}</div>
              <div className="ml-hm-a-ask">{ask('star')}{lastCard('star')}</div>
              <section className="ml-hm-a-methods ml-hm-wide-only" aria-label="西方的方法">
                <h2 className="ml-hm-sh">西方的方法</h2>
                <div className="ml-hm-duo">
                  {mcard('star', 'tarot', '/mingli/west/tarot.webp', '看清自己現在的心')}
                  <a className="ml-hm-mcard" href="#/me?v=astro" data-testid="ml-go-astro">
                    <span className="ml-hm-mimg" aria-hidden="true"><img src="/mingli/west/zodiac.webp" alt="" loading="lazy" /></span>
                    <b>本命星盤</b>
                    <span>照出生那一刻的行星位置排盤</span>
                  </a>
                </div>
              </section>
            </div>
          </section>
        </div>
      </div>
    </section>
  )
}

// 按鈕中心點（背景是固定層，用視窗座標）＋墨跡要放大幾倍才蓋滿整個畫面
function originOf(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  // 墨跡圖 200px、圖形本身約占 80%，放大到半徑超過最遠角落
  return { x, y, big: Math.ceil((far * 2) / 150) + 1 }
}
