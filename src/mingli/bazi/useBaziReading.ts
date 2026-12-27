// 八字的 AI 解讀：只有按按鈕（ask）才會叫 AI；存過的直接拿出來用。換主題、大運、分頁來回都不會自己重送
import { useCallback, useEffect, useState } from 'react'
import { fetchAiReading, isAiLimited, isAiRefusal } from '../ai'
import type { AiRefusal, AiRequest, ThreadEntry } from '../ai'
import { findReading, loadReadings, onWipe, pageMark, readingKey, saveFollowups, saveReading, type ReadingOf, type SavedReading, type SavedReadings } from '../storage/baziReading'

type Issue = { refusal: AiRefusal['refusal'] } | { limited: boolean }
type Outcome = { saved: SavedReading } | Issue

// 還在等的請求。切到別的分頁不取消：額度已經用掉了，寫好照樣存起來；回來時接著等，不重叫
const running = new Map<string, { of: ReadingOf; done: Promise<Outcome> }>()
// 沒成功、還沒給人看過的結果（婉拒帶著求助專線，不能漏掉）：只放記憶體，顯示過就丟
const unseen = new Map<string, { of: ReadingOf; what: Issue }>()
// 刪除生日：等著的、還沒看的都作廢，同一個生日重填後可以馬上再按
onWipe(() => { running.clear(); unseen.clear() })

// 這份生辰最近一次問的，還在等或還沒看到結果；回到頁面時停在那個主題與大運
export const pendingOf = (birth: string): ReadingOf | undefined =>
  [...running.values(), ...unseen.values()].map((x) => x.of).filter((o) => o.birth === birth).at(-1)

async function run(key: string, req: AiRequest, mark: ReturnType<typeof pageMark>): Promise<Outcome> {
  const since = await mark
  const r = await fetchAiReading(req)
  if (!r || isAiLimited(r)) return { limited: r !== null }
  if (isAiRefusal(r)) return { refusal: r.refusal }
  const saved: SavedReading = { at: Date.now(), reading: r, followups: [] }
  // 存好才顯示：看到解讀就馬上重新整理也還在
  await saveReading(key, saved, since)
  return { saved }
}

export function useBaziReading(of: ReadingOf) {
  const { birth } = of
  const [all, setAll] = useState<SavedReadings | null>(null) // null＝還在讀這台裝置存的
  const [resumed] = useState(() => new Map(running)) // 打開這一頁時還在等的
  const [waiting, setWaiting] = useState<string[]>(() => [...resumed.keys()])
  const [issues, setIssues] = useState<Record<string, Issue | undefined>>(() => Object.fromEntries([...unseen].map(([k, x]) => [k, x.what])))
  const key = readingKey(of)

  const settle = useCallback((k: string, o: Outcome) => {
    setWaiting((w) => w.filter((x) => x !== k))
    if ('saved' in o) setAll((cur) => ({ ...cur, [k]: o.saved }))
    else setIssues((cur) => ({ ...cur, [k]: o }))
  }, [])

  useEffect(() => {
    let alive = true
    // 先接上還在等的，再讀存過的：讀的期間剛好寫好也不會漏
    for (const [k, x] of resumed) void x.done.then((o) => { if (alive) settle(k, o) })
    loadReadings(birth).then((r) => { if (alive) setAll((cur) => ({ ...r, ...cur })) })
    return () => { alive = false }
  }, [birth, resumed, settle])

  const loading = waiting.includes(key)
  const issue = issues[key] ?? null
  // 畫面上看到了就不用再留
  useEffect(() => { if (issue && !loading) unseen.delete(key) }, [issue, loading, key])

  const ask = (req: AiRequest) => {
    if (running.has(key)) return
    unseen.delete(key)
    setIssues((cur) => ({ ...cur, [key]: undefined }))
    setWaiting((w) => [...w, key])
    const done: Promise<Outcome> = run(key, req, pageMark()).then((o) => {
      // 刪除生日後這裡可能已經是別的請求：只動自己那一筆
      if (running.get(key)?.done === done) {
        running.delete(key)
        if (!('saved' in o)) unseen.set(key, { of, what: o })
      }
      return o
    })
    running.set(key, { of, done })
    void done.then((o) => settle(key, o))
  }

  const found = all && findReading(all, of)
  const saved = found ? all[found] : null
  // 追問有變（多一則、清除）：先存好再更新畫面
  const setFollowups = async (followups: ThreadEntry[]) => {
    if (!found || !saved) return
    await saveFollowups(found, saved.at, followups)
    setAll((cur) => (cur?.[found]?.at === saved.at ? { ...cur, [found]: { ...saved, followups } } : cur))
  }

  return {
    loaded: all !== null,
    loading,
    // 一份解讀一個 id：重新解讀後是新的一份，追問從頭開始
    id: found && saved ? `${found}#${saved.at}` : null,
    saved,
    issue,
    ask,
    setFollowups,
  }
}
