// 八字的 AI 解讀與追問：先選主題，按了才叫 AI。寫好的存在這台裝置，同一個主題、大運、近況再打開就直接看，不重寫
import { useState } from 'react'
import { AI_LIMIT_TEXT, clipContext, proxyUrl, strengthDiffers } from '../ai'
import type { AiReading, FollowupResult } from '../ai'
import ContextField from '../ui/ContextField'
import { AiHelpLine, AiLoading, AiReadingView, AiRefusalView } from '../ui/AiReadingView'
import { session, updateSession } from '../ui/session'
import { useFollowup } from '../ui/useFollowup'
import FollowupPanel from '../ziwei/ui/FollowupPanel'
import { birthKey } from '../storage/baziReading'
import type { Person } from '../storage/birth'
import type { BaziChart } from './engine'
import { TOPICS, TOPIC_QUESTION, baziFacts, baziTone } from './aiFacts'
import type { Topic } from './aiFacts'
import type { Plain } from './plain'
import { pendingOf, useBaziReading } from './useBaziReading'

const SUGGESTIONS = ['那我該怎麼做？', '今年要留意什麼？', '格局是什麼意思？']
interface Gz { stem: string; branch: string }

const dayText = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

// luck：畫面上選中的大運；current：現在真的在走的那步
export default function BaziAi({ person, chart, plain, luck, current, year }: { person: Person; chart: BaziChart; plain: Plain; luck: Gz | undefined; current: Gz | undefined; year: Gz }) {
  // 上次問的還沒看到結果就離開過：連近況一起還原，才找得到那一份
  const [asked] = useState(() => pendingOf(birthKey(person)))
  const [topic, setTopic] = useState<Topic>(() => TOPICS.find((t) => t === asked?.topic) ?? '個性')
  // 在別頁改過的近況：先留著，看完上次的結果再讓使用者換過去
  const [newer, setNewer] = useState(() => (asked && (asked.context ?? '') !== (clipContext(session.context) ?? '') ? session.context : null))
  const [swapped, setSwapped] = useState(0) // 按「改用新的近況」才換一個輸入框；自己打字時不可以換，焦點和選字會斷
  const [context, setContext] = useState(newer === null ? session.context : asked?.context ?? '')
  // 使用者一動欄位，之前在別頁改的那份就作廢，不能再拿來蓋掉剛打的
  const changeContext = (v: string) => { setContext(v); updateSession({ context: v }); setNewer(null) }
  const clean = clipContext(context)
  const facts = baziFacts(chart, plain, topic, luck, year, current), tone = baziTone(facts), question = TOPIC_QUESTION[topic]
  const ai = useBaziReading({ birth: birthKey(person), topic, luck: luck ? luck.stem + luck.branch : '', year: year.stem + year.branch, context: clean })
  const { saved, issue, loading } = ai
  const followup = useFollowup({
    kind: 'bazi', key: loading ? null : ai.id, facts, tone, question, context: clean,
    reading: loading ? null : saved?.reading ?? null, saved: saved?.followups, onAdd: ai.onAdd, onClear: ai.onClear,
  })

  // 強弱的檢查會猜錯，所以不丟掉那份；說法不同時提醒以排盤為準
  const strengthNote = (r: AiReading | FollowupResult) => strengthDiffers(facts, r) && (
    <p className="ml-bz-note" data-testid="ml-bz-ai-strength" role="note">AI 這次對強弱的說法跟排盤不太一樣，以上面的排盤為準。</p>
  )

  // 沒有設定 AI 網址：整段不出現，頁面其他部分照常
  if (proxyUrl() === '') return null
  const ask = () => ai.ask({ kind: 'bazi', question, facts, tone, context: clean })
  const refusal = issue && 'refusal' in issue ? issue.refusal : null
  return (
    <section className="ml-bz-ai" aria-label="AI 解讀" data-testid="ml-bz-ai" data-loaded={ai.loaded}>
      <h2 className="ml-v-h2 ml-bz-h">想看得更細</h2>
      <p className="ml-bz-note" data-testid="ml-bz-ai-note">選一個主題，AI 會照上面算好的結果寫給你看。不送生日和時間，但會送出命盤的判斷資料（日主、十神、強弱、大運這些）。</p>
      <div className="ml-v-sg ml-bz-topics" role="group" aria-label="主題">
        {TOPICS.map((t) => (
          <button key={t} type="button" data-testid={`ml-bz-topic-${t}`} aria-pressed={t === topic} disabled={loading} onClick={() => setTopic(t)}>{t}</button>
        ))}
      </div>
      <ContextField key={swapped} value={context} canEdit={!loading} onChange={changeContext} />
      {loading && <AiLoading />}
      {!loading && refusal && <AiRefusalView refusal={refusal} />}
      {!loading && issue && !refusal && (
        <>
          <p className="ml-bz-aifail" data-testid="ml-bz-ai-error" role="status">{'limited' in issue && issue.limited ? AI_LIMIT_TEXT : 'AI 暫時無法解讀，稍後再試。上面的說明不受影響'}{saved && '。下面是上次的解讀'}</p>
          <AiHelpLine />
        </>
      )}
      {!loading && newer !== null && (
        <div className="ml-bz-again" data-testid="ml-bz-ai-newer">
          <p className="ml-bz-note">這是你上次問的結果。你後來{newer.trim() ? `把近況改成「${newer.trim()}」` : '把近況清空了'}，要用新的再問，按這裡。</p>
          <button type="button" className="ml-v-ol" data-testid="ml-bz-ai-use-newer" onClick={() => { changeContext(newer); setSwapped(swapped + 1) }}>改用新的近況</button>
        </div>
      )}
      {!loading && saved && (
        <>
          <p className="ml-bz-note" data-testid="ml-bz-ai-date">上次解讀：{dayText(saved.at)}</p>
          {strengthNote(saved.reading)}
          <AiReadingView reading={saved.reading} />
          {/* 跟塔羅、梅花一樣接在解讀下面，不黏在畫面底部 */}
          <FollowupPanel
            key={ai.id} entries={followup.entries} status={followup.status} refusal={followup.refusal} canAsk inline
            suggestions={SUGGESTIONS} onSend={followup.send} onClear={followup.clear} clearFailed={followup.clearFailed} noteOf={strengthNote}
          />
          <div className="ml-bz-again">
            <button type="button" className="ml-v-ol" data-testid="ml-bz-ai-again" disabled={followup.status === 'loading'} onClick={ask}>重新解讀</button>
            {ai.hadContext && <p className="ml-bz-note" data-testid="ml-bz-ai-had-context">上次有寫補充近況，這次沒有；要一樣的話先填回去。</p>}
            <p className="ml-bz-note">會再用掉一次今天的 AI 次數，寫好後換掉這一份。</p>
          </div>
        </>
      )}
      {ai.loaded && !loading && !saved && !refusal && (
        <button type="button" className="ml-v-btn" data-testid="ml-bz-ai-go" onClick={ask}>AI 解讀我的{topic}</button>
      )}
    </section>
  )
}
