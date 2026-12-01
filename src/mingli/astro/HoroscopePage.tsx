// 每日星座運勢：照台灣時間今天中午的真實行星位置，不叫 AI。同一天同一星座文字固定
import { useEffect, useMemo, useState } from 'react'
import '../ziwei/ui/ziwei.css'
import './astro.css'
import { setRealm } from '../ui/fx'
import { DAILY_MOON_HOUSE, RETRO_NOTES } from './cards'
import { SIGN_DATES, SIGN_IDS, moonHouseFor, retrogradesOf, signName, skyOf, taipeiDateKey, type SignId } from './daily'
import { degText } from './reading'

const isSign = (s: string | null): s is SignId => !!s && (SIGN_IDS as readonly string[]).includes(s)

export default function HoroscopePage({ params }: { params: URLSearchParams }) {
  const [sign, setSign] = useState<SignId>(() => { const s = params.get('sign'); return isSign(s) ? s : 'aries' })
  const [sky, setSky] = useState(() => skyOf())
  useEffect(() => { setRealm('west') }, [])
  // 網頁開著跨過台灣午夜：切回這個分頁、或每分鐘檢查一次，日期變了就換成今天的
  useEffect(() => {
    // 先只比日期，日期變了才重算行星位置（每分鐘檢查很省）
    const check = () => setSky((old) => (taipeiDateKey() === old.date ? old : skyOf()))
    const onVis = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVis)
    const t = setInterval(check, 60_000)
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(t) }
  }, [])

  const house = moonHouseFor(sign, sky)
  const card = DAILY_MOON_HOUSE[house]
  const moon = sky.planets.find((p) => p.id === 'moon')!
  const retros = retrogradesOf(sky)
  const name = signName(sign)
  const [, mo, d] = sky.date.split('-').map(Number)
  const pick = (s: SignId) => { setSign(s); history.replaceState(null, '', `#/horoscope?sign=${s}`) }
  const others = useMemo(() => SIGN_IDS.map((s, i) => ({ s, name: signName(s), dates: SIGN_DATES[i] })), [])

  return (
    <section className="ml-view ml-natal ml-horo" data-testid="ml-horoscope" data-sign={sign} data-date={sky.date}>
      {/* 標題橫幅：右邊是選中星座的人物，四周淡進底色；換星座時重新淡入。星座按鈕放在橫幅下面，不跟人物重疊 */}
      <div className="ml-horo-top">
        <div className="ml-horo-hero" aria-hidden="true">
          <img key={sign} src={`/mingli/zodiac/full/${sign}.webp`} alt="" data-testid="ml-horo-figure" />
        </div>
        <div className="ml-zhead">
          <span className="ml-tarot-sub">Daily Horoscope・{mo}/{d}</span>
          <h1 className="ml-tarot-question" data-testid="ml-horo-title">{name}座・今天</h1>
          <p className="ml-z-hint">{SIGN_DATES[SIGN_IDS.indexOf(sign)]}出生</p>
        </div>
      </div>
      <div className="ml-astro-signs" role="group" aria-label="選星座">
        {others.map((o) => (
          <button key={o.s} type="button" className="ml-pill" aria-pressed={o.s === sign} data-testid={`ml-horo-pick-${o.s}`} onClick={() => pick(o.s)}>
            <img src={`/mingli/zodiac/${o.s}.webp`} alt="" loading="lazy" />
            <span className="ml-pill-name">{o.name}</span>
          </button>
        ))}
      </div>
      <div className="ml-reading" data-testid="ml-horo-reading">
        <div className="ml-verdict">
          <div className="ml-verdict-k">今天的主題</div>
          <div className="ml-verdict-v" data-testid="ml-horo-theme">{card.theme}</div>
        </div>
        <article className="ml-astro-item">
          <h3>{card.title}</h3>
          <p data-testid="ml-horo-text">{card.text}</p>
          <p className="ml-astro-tip">可以做的小事：{card.tip}</p>
          <span className="ml-basis" data-testid="ml-horo-basis">依據：今天中午月亮在{degText(moon)}，以{name}座為第 1 宮算是第 {house} 宮</span>
        </article>
        {retros.map((id) => {
          const p = sky.planets.find((x) => x.id === id)!
          return (
            <article className="ml-astro-item" key={id} data-testid="ml-horo-retro">
              <h3>{RETRO_NOTES[id].title}</h3>
              <p>{RETRO_NOTES[id].text}</p>
              <span className="ml-basis">依據：{p.name}在{degText(p)}・逆行中</span>
            </article>
          )
        })}
      </div>
      <p className="ml-note">月亮大約兩天半換一個星座，台灣時間每天 00:00 更新。想看專屬於你的，排一張本命星盤。</p>
      <div className="ml-zactions">
        <a className="ml-zcta ml-astro-cta" href="#/me?v=astro" data-testid="ml-horo-natal">排我的本命星盤</a>
      </div>
    </section>
  )
}
