// 牌面風格切換：星空／水墨，塔羅頁與今日一牌頁共用同一個設定
import { DECKS, setDeck, useDeck } from './cardArt'

export function DeckSwitch({ className = '' }: { className?: string }) {
  const deck = useDeck()
  return (
    <div className={`ml-deck ${className}`.trim()} role="group" aria-label="牌面風格" data-testid="ml-deck">
      <span className="ml-deck-label">牌面</span>
      {DECKS.map((d) => (
        <button
          key={d.id}
          type="button"
          className="ml-deck-opt"
          data-testid={`ml-deck-${d.id}`}
          aria-pressed={deck === d.id}
          onClick={() => setDeck(d.id)}
        >
          {d.label}
        </button>
      ))}
    </div>
  )
}
