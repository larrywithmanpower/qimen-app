// 塔羅牌面與牌背：兩套 webp，檔名相同
// - 星空（預設）：public/mingli/tarot-star/
// - 水墨：public/mingli/tarot/
// 使用者在塔羅頁、今日一牌頁切換，記在這台裝置
// Playwright 測試在 Node 裡只用 cardFile，那邊沒有 import.meta.env
import { useSyncExternalStore } from 'react'

const BASE = import.meta.env?.BASE_URL

// 小牌花色依牌序排列：權杖、聖杯、寶劍、錢幣，每組 14 張（A、2～10、侍者、騎士、皇后、國王）
const MINOR_SUITS = ['wands', 'cups', 'swords', 'pentacles'] as const

const pad2 = (n: number) => String(n).padStart(2, '0')

/** 牌的檔名（不含副檔名），例如 major-00、wands-01 */
export function cardFile(index: number): string {
  if (index < 22) return `major-${pad2(index)}`
  const m = index - 22
  return `${MINOR_SUITS[Math.floor(m / 14)]}-${pad2((m % 14) + 1)}`
}

export type Deck = 'star' | 'ink'
export const DECKS: { id: Deck; label: string }[] = [
  { id: 'star', label: '星空' },
  { id: 'ink', label: '水墨' },
]
const DECK_DIR: Record<Deck, string> = { star: 'tarot-star', ink: 'tarot' }
export const DECK_KEY = 'ml-tarot-deck'

export const faceSrc = (index: number, deck: Deck = 'star'): string => `${BASE}mingli/${DECK_DIR[deck]}/${cardFile(index)}.webp`
export const backSrc = (deck: Deck = 'star'): string => `${BASE}mingli/${DECK_DIR[deck]}/back.webp`
export const backSmSrc = (deck: Deck = 'star'): string => `${BASE}mingli/${DECK_DIR[deck]}/back-sm.webp`

// 讀不到（私密模式等）或值不認得就用星空
function readDeck(): Deck {
  try {
    return localStorage.getItem(DECK_KEY) === 'ink' ? 'ink' : 'star'
  } catch {
    return 'star'
  }
}

const listeners = new Set<() => void>()
let current: Deck | null = null

export function getDeck(): Deck {
  if (current === null) current = readDeck()
  return current
}

export function setDeck(deck: Deck) {
  current = deck
  try {
    localStorage.setItem(DECK_KEY, deck)
  } catch {
    // 存不了就只在這次使用
  }
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** 目前的牌面風格；任何一頁切換，所有用到的地方一起換 */
export function useDeck(): Deck {
  return useSyncExternalStore(subscribe, getDeck, () => 'star' as Deck)
}
