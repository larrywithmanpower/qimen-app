// 本命星盤解說：照盤面挑知識卡，每段附依據字串（星座、度分、宮位直接從盤面產生，不手打）
import type { NatalChart, PlanetPos, Position, Aspect } from './engine'
import { SIGN_CARDS, HOUSE_CARDS, ASPECT_CARDS, type AstroCard } from './cards'

export interface ReadingItem { key: string; title: string; text: string; basis: string; source: string }
export interface ReadingSection { key: string; title: string; items: ReadingItem[] }

const NAME: Record<string, string> = {
  sun: '太陽', moon: '月亮', mercury: '水星', venus: '金星', mars: '火星', jupiter: '木星', saturn: '土星',
  uranus: '天王星', neptune: '海王星', pluto: '冥王星', asc: '上升', mc: '天頂',
}
export const degText = (p: Position) => `${p.sign}座 ${p.deg}°${String(p.min).padStart(2, '0')}′`
export const planetBasis = (p: PlanetPos) => `${p.name}在${degText(p)}${p.house ? `（第 ${p.house} 宮）` : ''}${p.retro ? '・逆行' : ''}`

const item = (key: string, card: AstroCard, basis: string): ReadingItem => ({ key, title: card.title, text: card.text, basis, source: card.source })

const PERSONAL = ['sun', 'moon', 'mercury', 'venus', 'mars'] as const

export function natalReading(c: NatalChart): ReadingSection[] {
  const by = Object.fromEntries(c.planets.map((p) => [p.id, p])) as Record<string, PlanetPos>
  const sections: ReadingSection[] = []

  // 一、三個最重要的點：太陽、月亮、上升（不知道時間就只有日月，月亮附一天範圍）
  const big: ReadingItem[] = [item('sun', SIGN_CARDS.sun[by.sun.sign], planetBasis(by.sun))]
  if (c.moonRange && c.moonRange[0].sign !== c.moonRange[1].sign) {
    const [a, b] = c.moonRange
    big.push({
      key: 'moon', title: '月亮星座要看出生時間',
      text: `你出生那天，月亮從${a.sign}座走進${b.sign}座。不知道出生時間時沒辦法確定是哪一個，兩張都附上，讀起來比較像你的那張，多半就是。`,
      basis: `月亮當天 00:00 在${degText(a)}、23:59 在${degText(b)}`, source: '依當天星曆計算',
    })
    big.push(item('moon-a', SIGN_CARDS.moon[a.sign], `可能一：月亮在${a.sign}座`))
    big.push(item('moon-b', SIGN_CARDS.moon[b.sign], `可能二：月亮在${b.sign}座`))
  } else {
    big.push(item('moon', SIGN_CARDS.moon[by.moon.sign], planetBasis(by.moon)))
  }
  if (c.asc) big.push(item('asc', SIGN_CARDS.asc[c.asc.sign], `上升在${degText(c.asc)}`))
  sections.push({ key: 'big3', title: c.asc ? '太陽、月亮、上升' : '太陽與月亮', items: big })

  // 二、思考、愛、行動：水星、金星、火星的星座
  sections.push({
    key: 'personal', title: '想法、感情、行動',
    items: (['mercury', 'venus', 'mars'] as const).map((id) => item(id, SIGN_CARDS[id][by[id].sign], planetBasis(by[id]))),
  })

  // 三、落在哪個生活領域：五顆個人行星的宮位（要有出生時間）
  if (c.timeKnown) {
    sections.push({
      key: 'houses', title: '力氣用在哪裡',
      items: PERSONAL.map((id) => item(`h-${id}`, HOUSE_CARDS[id][by[id].house!], planetBasis(by[id]))),
    })
  }

  // 四、最明顯的相位：個人行星之間、或個人行星跟上升，最多 4 個，越精準越前面
  const tight = c.aspects
    .filter((a) => isPersonal(a.a) || isPersonal(a.b))
    .filter((a) => a.a !== 'mc' && a.b !== 'mc')
    .sort((x, y) => x.orb - y.orb)
    .slice(0, 4)
  if (tight.length) {
    sections.push({
      key: 'aspects', title: '星星之間的拉扯與合作',
      items: tight.map((a) => aspectItem(a)),
    })
  }
  return sections
}

const isPersonal = (id: Aspect['a']) => (PERSONAL as readonly string[]).includes(id) || id === 'asc'

function aspectItem(a: Aspect): ReadingItem {
  const card = ASPECT_CARDS[a.kind]
  return {
    key: `asp-${a.a}-${a.b}`,
    title: `${NAME[a.a]}${a.kind}${a.kind === '合' ? '' : '相'}${NAME[a.b]}`,
    text: card.text,
    basis: `${NAME[a.a]}與${NAME[a.b]}${a.kind === '合' ? '合相' : `成${a.kind}相`}，誤差 ${a.orb.toFixed(1)}°`,
    source: card.source,
  }
}
