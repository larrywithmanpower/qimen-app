// 八字的 AI 解讀：只有按按鈕（ask）才會叫 AI；存過的直接拿出來用。換主題、大運、分頁來回都不會自己重送
import { useCallback, useEffect, useState } from 'react'
import { fetchAiReading, isAiLimited, isAiRefusal } from '../ai'
import type { AiRefusal, AiRequest, ThreadEntry } from '../ai'
import { findReading, loadReadings, readingKey, saveReading, wipeCount, type ReadingOf, type SavedReading, type SavedReadings } from '../storage/baziReading'

type Issue = { refusal: AiRefusal['refusal'] } | { limited: boolean }
// gone：等的時候按了「刪除生日」，這份回答不要了
type Outcome = { saved: SavedReading } | Issue | 'gone'

// 還在等的請求。切到別的分頁不取消：額度已經用掉了，寫好照樣存起來；回來時接著等，不重叫
const running = new Map<string, Promise<Outcome>>()

async function run(key: string, req: AiRequest): Promise<Outcome> {
  const since = wipeCount()
  const r = await fetchAiReading(req)
  if (since !== wipeCount()) return 'gone'
  if (!r || isAiLimited(r)) return { limited: r !== null }
  if (isAiRefusal(r)) return { refusal: r.refusal }
  const saved: SavedReading = { at: Date.now(), reading: r, followups: [] }
  // 存好才顯示：看到解讀就馬上重新整理也還在
  return (await saveReading(key, saved, since)) ? { saved } : 'gone'
}

export function useBaziReading(of: ReadingOf) {
  const { birth } = of
  const [all, setAll] = useState<SavedReadings | null>(null) // null＝還在讀這台裝置存的
  const [resumed] = useState(() => new Map(running)) // 打開這一頁時還在等的
  const [waiting, setWaiting] = useState<string[]>(() => [...resumed.keys()])
  const [issue, setIssue] = useState<{ key: string; what: Issue } | null>(null)
  const [since] = useState(wipeCount)
  const key = readingKey(of)

  const settle = useCallback((k: string, o: Outcome) => {
    setWaiting((w) => w.filter((x) => x !== k))
    if (o === 'gone') return
    if ('saved' in o) setAll((cur) => ({ ...cur, [k]: o.saved }))
    else setIssue({ key: k, what: o })
  }, [])

  useEffect(() => {
    let alive = true
    // 先接上還在等的，再讀存過的：讀的期間剛好寫好也不會漏
    for (const [k, p] of resumed) void p.then((o) => { if (alive) settle(k, o) })
    loadReadings(birth).then((r) => { if (alive) setAll((cur) => ({ ...r, ...cur })) })
    return () => { alive = false }
  }, [birth, resumed, settle])

  const ask = (req: AiRequest) => {
    if (running.has(key)) return
    setIssue(null)
    setWaiting((w) => [...w, key])
    const p = run(key, req).finally(() => running.delete(key))
    running.set(key, p)
    void p.then((o) => settle(key, o))
  }

  const found = all && findReading(all, of)
  const saved = found ? all[found] : null
  // 追問有變（多一則、清除）：先存好再更新畫面
  const setFollowups = async (followups: ThreadEntry[]) => {
    if (!found || !saved) return
    const next = { ...saved, followups }
    if (await saveReading(found, next, since)) setAll((cur) => (cur?.[found]?.at === next.at ? { ...cur, [found]: next } : cur))
  }

  return {
    loaded: all !== null,
    loading: waiting.includes(key),
    // 一份解讀一個 id：重新解讀後是新的一份，追問從頭開始
    id: found && saved ? `${found}#${saved.at}` : null,
    saved,
    issue: issue?.key === key ? issue.what : null,
    ask,
    setFollowups,
  }
}
