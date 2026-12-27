// 本命星盤：照出生時間、地點排盤＋短句解說。不叫 AI，每段附盤面依據
import { useEffect, useMemo, useState } from 'react'
import './astroPage.css'
import { setRealm } from '../ui/fx'
import ChartTabs from '../ui/ChartTabs'
import Phrases from '../ui/Phrases'
import { BirthGate } from '../ui/BirthPage'
import { BirthWho } from '../ui/BirthHead'
import { ClearFailed, OtherBirths } from '../ui/BirthKit'
import { zodiacImage } from '../ui/images'
import ChartWheel from './ChartWheel'
import { PLANET_GLYPH, T } from './wheel'
import { SIGNS, type Sign } from './engine'
import { SIGN_IDS } from './daily'
import { cityById } from './cities'
import { natalReading } from './reading'
import { posText, shortReading, type ShortItem } from './short'
import { chartOf } from './storage'
import { isClock, natalBirthOf, type Person } from '../storage/birth'
import { useBirth, type BirthState } from '../storage/useBirth'

const validDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && y >= 1900 && dt.getMonth() === m - 1 && dt.getDate() === d && dt <= new Date()
}

// 網址帶參數（測試用）：?d=1975-07-01&t=12:00&c=taipei，t 可為 unknown
function personFromParams(p: URLSearchParams): Person | null {
  const d = p.get('d'), t = p.get('t'), c = p.get('c')
  if (!d || !validDate(d) || !c || !cityById(c) || !(t === 'unknown' || isClock(t))) return null
  return { date: d, clock: t, timeIndex: null, gender: null, cityId: c }
}

const ready = (p: Person) => !!cityById(natalBirthOf(p)?.cityId ?? '')
const lack = (p: Person) => `再填${p.clock === null ? '幾點幾分和' : ''}出生地就能排。`

export default function AstroPage({ params }: { params: URLSearchParams }) {
  const [given] = useState(() => personFromParams(params))
  const state = useBirth(ready, given)
  useEffect(() => { setRealm('west') }, [])
  if (state.phase !== 'chart' || !state.person) return <div className="ml-as-gate" data-testid="ml-astro" data-phase={state.phase}><BirthGate birth={state} need={lack} /></div>
  return <ChartView person={state.person} state={state} />
}

const Basis = ({ text }: { text: string }) => <p className="ml-as-basis" data-testid="ml-astro-basis"><span className="ml-v-gd ml-v-bk">依據</span>{text}</p>
const signId = (s: Sign) => SIGN_IDS[SIGNS.indexOf(s)]
const GLYPHS = [['sun', '太陽'], ['moon', '月亮'], ['mercury', '水星'], ['venus', '金星'], ['mars', '火星'], ['jupiter', '木星'], ['saturn', '土星'], ['uranus', '天王星'], ['neptune', '海王星'], ['pluto', '冥王星']] as const

const Rows = ({ items }: { items: ShortItem[] }) => (
  <ul className="ml-as-rows">
    {items.map((it) => (
      <li key={it.key} data-testid="ml-astro-row">
        <h3>{it.title}{it.key.startsWith('asp-') && <small>{it.basis}</small>}</h3>
        <p>{it.text}</p>
      </li>
    ))}
  </ul>
)

function ChartView({ person, state }: { person: Person; state: BirthState }) {
  const birth = useMemo(() => natalBirthOf(person)!, [person])
  const chart = useMemo(() => chartOf(birth), [birth])
  const r = useMemo(() => shortReading(chart), [chart])
  const more = useMemo(() => natalReading(chart), [chart])
  const city = cityById(birth.cityId)!
  const sun = chart.planets.find((p) => p.id === 'sun')!
  const place = [
    ...chart.planets.map((p) => ({ id: p.id as string, name: p.name, pos: `${posText(chart, p)}${p.retro ? '，逆行' : ''}`, house: p.house ? `第 ${p.house} 宮` : '' })),
    ...(chart.asc ? [{ id: 'asc', name: '上升', pos: `${chart.asc.sign} ${chart.asc.deg}°${String(chart.asc.min).padStart(2, '0')}′`, house: '' }] : []),
    ...(chart.mc ? [{ id: 'mc', name: '天頂', pos: `${chart.mc.sign} ${chart.mc.deg}°${String(chart.mc.min).padStart(2, '0')}′`, house: '' }] : []),
  ]
  // 手機先收起來，平板以上直接攤開
  const [open, setOpen] = useState(() => window.matchMedia('(min-width: 720px)').matches)
  return (
    <section className="ml-v ml-as" data-testid="ml-astro" data-phase="chart">
      <div className="ml-as-hd">
        <div>
          <ChartTabs now="astro" />
          <BirthWho person={person} city={`出生地${city.name}`} onEdit={state.redo} />
          <h1 className="ml-v-h1" data-testid="ml-astro-title"><Phrases text={r.title} /></h1>
          <p className="ml-as-lead">{r.lead}</p>
          <p className="ml-as-do"><b>可以這樣做</b><span>{r.act}</span></p>
          <Basis text={r.basis} />
          {!chart.timeKnown && <p className="ml-as-basis" data-testid="ml-astro-notime">不知道幾點幾分：用當天中午排，不顯示上升和宮位。補上出生時間會更完整。</p>}
        </div>
        <div className="ml-as-wheel">
          <ChartWheel chart={chart} />
          <p className="ml-as-legend">
            <span>外圈是十二星座{chart.timeKnown && '，數字是宮位'}</span>
            <span><b className="ml-as-soft">藍線</b>合作</span><span><b className="ml-as-hard">紅線</b>拉扯</span>
          </p>
          <p className="ml-as-legend ml-as-glyphs">
            {GLYPHS.map(([id, name]) => <span key={id}><b aria-hidden="true">{PLANET_GLYPH[id] + T}</b> {name}</span>)}
            <span><b>R</b> 逆行，力量往內走</span>
          </p>
        </div>
      </div>

      <h2 className="ml-v-h2 ml-as-s">先認識這{r.big.length === 3 ? '三' : '兩'}個</h2>
      <div className="ml-as-big" data-testid="ml-astro-big3">
        {r.big.map((it) => (
          <article key={it.key} data-testid={`ml-astro-${it.key}`}>
            {it.sign && <img src={zodiacImage(signId(it.sign))} alt="" loading="lazy" />}
            <div>
              <h3 className="ml-as-k">{it.label}</h3>
              <p className="ml-as-n">{it.title}</p>
              <p>{it.text}</p>
              <Basis text={it.basis} />
            </div>
          </article>
        ))}
      </div>
      <div className="ml-as-three">
        {r.personal.map((it) => (
          <article key={it.key} data-testid={`ml-astro-${it.key}`}>
            <h3 className="ml-as-k">{it.label}</h3>
            <p className="ml-as-n">{it.title}</p>
            <p>{it.text}</p>
            <Basis text={it.basis} />
          </article>
        ))}
      </div>

      <div className="ml-as-two">
        {r.houses.length > 0 && <section data-testid="ml-astro-houses"><h2 className="ml-v-h2">力氣用在哪裡</h2><Rows items={r.houses} /></section>}
        {r.aspects.length > 0 && <section data-testid="ml-astro-aspects"><h2 className="ml-v-h2">哪裡順、哪裡卡</h2><Rows items={r.aspects} /></section>}
      </div>

      <details className="ml-as-fold" data-testid="ml-astro-places" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary><h2 className="ml-v-h2">完整位置</h2><span>{chart.timeKnown ? '十顆星、上升、天頂' : '十顆星'}{'\u3000'}{open ? '收起 ▴' : '展開 ▾'}</span></summary>
        <dl className="ml-as-places" data-testid="ml-astro-table" style={{ gridTemplateRows: `repeat(${Math.ceil(place.length / 2)}, auto)` }}>
          {place.map((p) => (
            <div key={p.id} data-testid={`ml-astro-row-${p.id}`}><dt>{p.name}</dt><dd>{p.pos}</dd><dd>{p.house}</dd></div>
          ))}
        </dl>
        <p className="ml-as-basis" data-testid="ml-astro-method">
          {chart.timeKnown ? `宮位用${chart.houseSystem === 'Placidus' ? '最常見的 Placidus 分法' : ' Porphyry 分法（緯度太高時改用這種）'}。` : ''}行星位置依天文星曆計算
        </p>
      </details>
      <details className="ml-as-fold" data-testid="ml-astro-more">
        <summary><h2 className="ml-v-h2">更詳細的說明</h2><span>展開 ▾</span></summary>
        {more.map((s) => (
          <section key={s.key} data-testid={`ml-astro-sec-${s.key}`}>
            <h3 className="ml-as-k">{s.title}</h3>
            <div className="ml-as-long">
              {s.items.map((it) => (
                <article key={it.key} data-testid="ml-astro-item">
                  <h4 className="ml-as-n">{it.title}</h4>
                  <p>{it.text}</p>
                  <Basis text={it.basis} />
                </article>
              ))}
            </div>
          </section>
        ))}
      </details>

      <div className="ml-as-ft">
        {(chart.signRange.sun ? chart.signRange.sun.map((x) => x.sign) : [sun.sign]).map((sg) => (
          <a key={sg} className="ml-v-ol" href={`#/horoscope?sign=${signId(sg)}`} data-testid="ml-astro-today">看{sg}座今天的運勢</a>
        ))}
        <button type="button" className="ml-v-ol" data-testid="ml-clear-birth" onClick={() => { void state.clear() }}>刪除生日</button>
        <ClearFailed state={state} />
        <OtherBirths others={state.others} onPick={state.pick} />
        <p className="ml-v-mu" data-testid="ml-privacy-line">生日只存在這台裝置，不會上傳。</p>
      </div>
    </section>
  )
}
