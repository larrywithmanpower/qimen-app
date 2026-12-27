// 八字的 AI 解讀與追問：先選主題，按了才叫 AI；換主題、換大運、改近況就回到按鈕狀態
import { useState } from 'react'
import { AI_LIMIT_TEXT, clipContext, proxyUrl } from '../ai'
import ContextField from '../ui/ContextField'
import { AiHelpLine, AiLoading, AiRefusalView } from '../ui/AiReadingView'
import { session, updateSession } from '../ui/session'
import { useAiReading } from '../ui/useAiReading'
import { useFollowup } from '../ui/useFollowup'
import FollowupPanel from '../ziwei/ui/FollowupPanel'
import type { BaziChart } from './engine'
import { TOPICS, TOPIC_QUESTION, baziFacts, baziTone } from './aiFacts'
import type { Topic } from './aiFacts'
import type { Plain } from './plain'

const SUGGESTIONS = ['那我該怎麼做？', '今年要留意什麼？', '格局是什麼意思？']
interface Gz { stem: string; branch: string }

export default function BaziAi({ chart, plain, luck, year }: { chart: BaziChart; plain: Plain; luck: Gz | undefined; year: Gz }) {
  const [topic, setTopic] = useState<Topic>('個性')
  const [context, setContext] = useState(session.context)
  const [asked, setAsked] = useState<string | null>(null)
  const [retries, setRetries] = useState(0)
  const clean = clipContext(context)
  const base = [topic, luck ? luck.stem + luck.branch : '', clean ?? ''].join('|')
  const facts = baziFacts(chart, plain, topic, luck, year), tone = baziTone(facts), question = TOPIC_QUESTION[topic]
  const on = asked === base, key = `${base}#${retries}`
  const ai = useAiReading(on ? { kind: 'bazi', question, facts, tone, context: clean } : null, key)
  const followup = useFollowup({ kind: 'bazi', key: on ? key : null, facts, tone, question, context: clean, reading: ai.status === 'ok' ? ai.reading : null })

  // 沒有設定 AI 網址：整段不出現，頁面其他部分照常
  if (proxyUrl() === '') return null
  const ask = () => {
    if (ai.status === 'fail') setRetries((n) => n + 1)
    setAsked(base)
  }
  return (
    <section className="ml-bz-ai" aria-label="AI 解讀" data-testid="ml-bz-ai">
      <h2 className="ml-bz-h">想看得更細</h2>
      <p className="ml-bz-note">選一個主題，AI 會照上面算好的結果寫給你看。生日和時間不會送出去。</p>
      <div className="ml-bz-topics" role="group" aria-label="主題">
        {TOPICS.map((t) => (
          <button key={t} type="button" className="ml-pill" data-testid={`ml-bz-topic-${t}`} aria-pressed={t === topic} disabled={ai.status === 'loading'} onClick={() => setTopic(t)}>
            <span className="ml-pill-name">{t}</span>
          </button>
        ))}
      </div>
      <ContextField value={context} canEdit={ai.status !== 'loading'} onChange={(v) => { setContext(v); updateSession({ context: v }) }} />
      {ai.status === 'loading' && <AiLoading />}
      {ai.status === 'ok' && (
        <FollowupPanel
          entries={followup.entries} status={followup.status} refusal={followup.refusal} canAsk questionInHeader
          suggestions={SUGGESTIONS} onSend={followup.send} onClear={followup.clear}
        />
      )}
      {ai.status === 'refused' && <AiRefusalView refusal={ai.refusal} />}
      {ai.status === 'fail' && (
        <>
          <p className="ml-bz-aifail" data-testid="ml-bz-ai-error" role="status">{ai.limited ? AI_LIMIT_TEXT : 'AI 暫時無法解讀，稍後再試。上面的說明不受影響'}</p>
          <AiHelpLine />
        </>
      )}
      {(ai.status === 'idle' || ai.status === 'fail') && (
        <div className="ml-zactions ml-zactions-start">
          <button type="button" className="ml-zcta" data-testid="ml-bz-ai-go" onClick={ask}>AI 解讀我的{topic}</button>
        </div>
      )}
    </section>
  )
}
