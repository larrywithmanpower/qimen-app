// 問一件事：塔羅、梅花的共同入口。先寫問題（必填）、補充近況（選填），再選算法
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './ask.css'
import { backSrc, faceSrc, useDeck } from '../tarot/cardArt'
import ContextField from './ContextField'
import { setRealm } from './fx'
import { IMAGES, bgOf } from './images'
import { MAX_QUESTION_LEN, NEED_QUESTION } from './QuestionBar'
import { goTo } from './route'
import { SAMPLE_QUESTION, session, updateSession } from './session'

const STAR = 17 // 中間那張：星星
const EXAMPLES = ['這份工作還要不要做下去', '我跟他還有沒有機會', '這筆錢現在該不該花']

export default function AskPage() {
  const [question, setQuestion] = useState(session.question)
  const [context, setContext] = useState(session.context)
  const deck = useDeck()
  const [need, setNeed] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => { setRealm('east') }, [])
  // 問題長了輸入框跟著長高，不出現框內捲軸
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [question])

  const change = (q: string) => {
    setQuestion(q)
    setNeed(false)
    updateSession({ question: q.trim() })
  }
  const go = (method: 'tarot' | 'meihua') => {
    if (!question.trim()) {
      setNeed(true)
      box.current?.focus()
      return
    }
    updateSession({ question: question.trim(), method })
    goTo(`/${method}`)
  }

  return (
    <section className="ml-v ml-ask" data-testid="ml-ask">
      <h1 className="ml-v-h1 ml-ask-h1">你現在放不下<br />哪件事？</h1>
      <div className="ml-ask-in">
        <textarea
          ref={box} rows={1} className="ml-ask-q" data-testid="ml-ask-question" aria-label="你想問的事" placeholder={`例：${SAMPLE_QUESTION}`}
          maxLength={MAX_QUESTION_LEN} value={question}
          onChange={(e) => change(e.target.value.replace(/\n/g, ''))}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur() } }}
        />
        <small className="ml-ask-count">{[...question].length} / {MAX_QUESTION_LEN} 字</small>
      </div>
      {need && <p className="ml-ask-need" data-testid="ml-ask-need" role="status">{NEED_QUESTION}</p>}
      <div className="ml-ask-more">
        <div className="ml-ask-eg">
          <span className="ml-ask-eg-k">不知道怎麼問<span className="ml-ask-narrow">，點一句來改</span></span>
          {EXAMPLES.map((t) => (
            <button key={t} type="button" data-testid="ml-ask-example" onClick={() => { change(t); box.current?.focus() }}>{t}</button>
          ))}
        </div>
        <ContextField value={context} canEdit onChange={(v) => { setContext(v); updateSession({ context: v }) }} />
      </div>

      <div className="ml-ask-ways">
        <section className="ml-ask-way ml-ask-tarot" aria-label="塔羅">
          <div className="ml-ask-cards" data-testid="ml-ask-cards" aria-hidden="true">
            <span style={bgOf(backSrc(deck))} /><span style={bgOf(backSrc(deck))} /><span style={bgOf(faceSrc(STAR, deck))} />
          </div>
          <div className="ml-ask-tx">
            <h2 className="ml-v-h2">塔羅</h2>
            <p>想知道自己卡在哪、接下來會怎麼走。<br />抽三張：過去、現在、接下來。</p>
            <div className="ml-ask-go">
              <button type="button" className="ml-v-btn" data-testid="ml-ask-tarot" onClick={() => go('tarot')}>抽三張牌</button>
              <span>自己洗牌、自己選</span>
            </div>
          </div>
        </section>
        <section className="ml-ask-way ml-ask-meihua" aria-label="梅花易數">
          <div className="ml-ask-pic" style={bgOf(IMAGES.meihuaBg)} aria-hidden="true" />
          <div className="ml-ask-tx">
            <h2 className="ml-v-h2">梅花易數</h2>
            <p>想知道這件事成不成、該進還是該等。<br />用你按下去的時間起卦，先給結論。</p>
            <div className="ml-ask-go">
              <button type="button" className="ml-v-btn" data-testid="ml-ask-meihua" onClick={() => go('meihua')}>起一卦</button>
              <span>按一下就有，也可以自己報兩個數字</span>
            </div>
          </div>
        </section>
      </div>
      <p className="ml-v-mu ml-ask-privacy" data-testid="ml-ask-privacy">問過的事只存在這台裝置。解讀時問題會送給 AI，不會附上你的生日和姓名。</p>
    </section>
  )
}
