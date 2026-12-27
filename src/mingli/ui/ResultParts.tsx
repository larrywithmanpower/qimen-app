// 塔羅、梅花結果頁共用：問題＋一句結論、可以這樣做、各段解讀、最下面的按鈕
import type { ReactNode } from 'react'
import './result.css'
import { AI_NOTICE_TEXT, proxyUrl } from '../ai'
import type { AiReading } from '../ai'
import type { AiState } from './useAiReading'
import { AiHelpLine, AiLimitLine, AiLoading, AiRefusalView } from './AiReadingView'
import ComboPicker from './ComboPicker'
import Phrases from './Phrases'
import { goTo } from './route'
import { updateSession } from './session'

// 結論：AI 解讀中先顯示等待，婉拒就只放婉拒那段話，其他時候是一句大標題
export function ResultHead({ question, context, ai, verdict, children }: {
  question: string
  context?: string
  ai: AiState
  // 程式範本的那一句
  verdict: string
  children?: ReactNode
}) {
  const text = ai.status === 'ok' ? ai.reading.verdict : verdict
  const notice = ai.status === 'ok' ? ai.reading.notice ?? [] : []
  return (
    <div className="ml-res-head">
      <p className="ml-res-q" data-testid="ml-res-q">{question}</p>
      {context && <p className="ml-ctx-view" data-testid="ml-res-context">你的近況：{context}</p>}
      {notice.length > 0 && (
        <div className="ml-ai-notice" data-testid="ml-ai-notice" role="note">{notice.map((n) => <p key={n}>{AI_NOTICE_TEXT[n]}</p>)}</div>
      )}
      {ai.status === 'loading' && <AiLoading />}
      {ai.status === 'refused' && <AiRefusalView refusal={ai.refusal} />}
      {ai.status !== 'loading' && ai.status !== 'refused' && (
        <h1 className="ml-v-h1 ml-res-h1" data-long={[...text].length > 18} data-testid={ai.status === 'ok' ? 'ml-ai-verdict' : 'ml-verdict'}><Phrases text={text} /></h1>
      )}
      {ai.status === 'fail' && (
        <div className="ml-res-fail">
          {ai.limited ? <AiLimitLine /> : <p className="ml-ai-help" data-testid="ml-ai-fail" role="status">AI 解讀暫時沒辦法完成，先看程式排好的說明。</p>}
          <AiHelpLine />
        </div>
      )}
      {children}
    </div>
  )
}

// 可以這樣做：沒有這一句就整列不顯示
export function ResultAdvice({ text }: { text?: string }) {
  if (!text) return null
  return <div className="ml-v-do ml-res-do" data-testid="ml-advice"><b>可以這樣做</b><span>{text}</span></div>
}

// 依據一行：金色「依據」後面接盤面事實
export const Basis = ({ text, id = 'ml-basis' }: { text: string; id?: string }) => (
  <p className="ml-res-b" data-testid={id}><span className="ml-v-gd ml-v-bk">依據</span>{text}</p>
)

export function AiParagraphs({ reading }: { reading: AiReading }) {
  return (
    <div className="ml-res-ps" data-testid="ml-ai-reading">
      {reading.paragraphs.map((p, k) => (
        <section className="ml-res-p" key={k}>
          <h2 className="ml-v-h2">{p.title}</h2>
          <p>{p.text}</p>
          <Basis text={p.basis.join('；')} id="ml-ai-basis" />
          <div className="ml-ai-cards" data-testid="ml-ai-cards">
            {p.cards.map((c) => <span className="ml-ai-chip" key={c.id} title={c.source}>{c.title}</span>)}
          </div>
        </section>
      ))}
    </div>
  )
}

const OTHER = { tarot: ['meihua', '再用梅花看一次'], meihua: ['tarot', '再用塔羅看一次'] } as const

export function ResultFoot({ kind, ai, recordId, againText, onAgain }: { kind: 'tarot' | 'meihua'; ai: AiState; recordId: string | null; againText: string; onAgain: () => void }) {
  const [other, otherText] = OTHER[kind]
  return (
    <>
      <div className="ml-res-ft">
        {ai.status === 'ok' && (
          <p data-testid="ml-prediction">預測：{ai.reading.prediction.claim.replace(/。$/, '')}。到期會在「紀錄」請你對答案。</p>
        )}
        <button type="button" className="ml-v-ol" data-testid="ml-new-question" onClick={() => { updateSession({ question: '', context: '' }); goTo('/ask') }}>問新的問題</button>
        <button type="button" className="ml-v-ol" data-testid="ml-other-way" onClick={() => { updateSession({ method: other }); goTo(`/${other}`) }}>{otherText}</button>
        <button type="button" className="ml-v-ol" data-testid={kind === 'tarot' ? 'ml-again' : 'ml-recast'} onClick={onAgain}>{againText}</button>
      </div>
      {proxyUrl() !== '' && <ComboPicker fromId={recordId} kind={kind} />}
    </>
  )
}
