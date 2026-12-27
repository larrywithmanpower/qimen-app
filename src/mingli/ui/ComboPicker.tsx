// 「和塔羅／梅花合看」：點開列出 7 天內另一種算法的紀錄，挑一筆就進合併解讀頁
import { useState } from 'react'
import './records.css'
import { comboCandidates, COMBO_DAYS, loadRecords } from '../storage/records'
import type { ReadingRecord } from '../storage/records'
import { goTo } from './route'
import { updateSession } from './session'
import { comboPath, KIND_NAME, shortTime } from './recordText'

// kind：這筆紀錄是梅花還是塔羅（由呼叫端給，不從 id 猜）
// 打開時讀到的清單記著是哪一筆紀錄的（id）；換了一筆紀錄，舊清單就不算數、選單視為收起
export default function ComboPicker({ fromId, kind, label }: { fromId: string | null; kind: 'meihua' | 'tarot'; label?: string }) {
  const [opened, setOpened] = useState<{ id: string; from: ReadingRecord | null; list: { rec: ReadingRecord; same: boolean }[] } | null>(null)
  // 換了一筆紀錄：舊清單丟掉，換回來也要重新打開、重新讀
  if (opened && opened.id !== fromId) setOpened(null)
  if (!fromId) return null
  const open = opened?.id === fromId
  const state = open && opened.from ? { from: opened.from, list: opened.list } : null
  const other = kind === 'meihua' ? 'tarot' : 'meihua'

  const toggle = async () => {
    if (open) {
      setOpened(null)
      return
    }
    const id = fromId
    const all = await loadRecords()
    const from = all.find((r) => r.id === id) ?? null
    setOpened({ id, from, list: from ? comboCandidates(all, from) : [] })
  }
  // 沒有另一邊的紀錄：帶著同一個問題去算
  const goCast = () => {
    if (state) updateSession({ question: state.from.question, context: state.from.context ?? '', method: other })
    goTo(`/${other}`)
  }

  return (
    <div className="ml-combo" data-testid="ml-combo">
      <button type="button" className="ml-v-ol ml-combo-btn" data-testid="ml-combo-open" aria-expanded={open} onClick={toggle}>
        {label ?? `和${KIND_NAME[other]}合看`}
      </button>
      {open && !state && (
        <p className="ml-combo-empty ml-combo-panel" data-testid="ml-combo-lost" role="status">找不到這筆紀錄，可能已經刪掉，或是這個瀏覽器不讓網站存資料（例如無痕視窗），所以沒辦法合看。</p>
      )}
      {open && state && (
        <div className="ml-combo-panel" data-testid="ml-combo-panel">
          {state.list.length === 0 ? (
            <>
              <p className="ml-combo-empty" data-testid="ml-combo-empty">最近 {COMBO_DAYS} 天沒有{KIND_NAME[other]}紀錄。先用同一個問題{other === 'tarot' ? '抽一次塔羅' : '起一卦梅花'}，再回來合看。</p>
              <button type="button" className="ml-v-ol" data-testid="ml-combo-go" onClick={goCast}>去{other === 'tarot' ? '抽塔羅' : '起梅花'}</button>
            </>
          ) : (
            <>
              <p className="ml-combo-hint">選一筆{KIND_NAME[other]}紀錄跟這次合起來看（最近 {COMBO_DAYS} 天）</p>
              <ul className="ml-combo-list">
                {state.list.map(({ rec, same }) => (
                  <li key={rec.id}>
                    <button type="button" className="ml-combo-item" data-testid="ml-combo-item" data-same={same} onClick={() => goTo(comboPath(state.from, rec) ?? '/records')}>
                      <span className="ml-combo-q">{rec.question}</span>
                      <span className="ml-combo-meta">
                        {same && <span className="ml-v-gd" data-testid="ml-combo-same">同一題</span>}
                        <span>{shortTime(rec.at)}</span>
                        <span>{rec.title}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}
