// 紀錄：到期的預測回來對答案、說中多少、問過的事（可篩選、展開、合看、刪除）；全部只存在這台裝置
// 電腦、平板全部攤開；手機分「對答案」「問過的事」兩個分頁（用 data-tab 配 CSS 切，內容只寫一份）
import { useEffect, useState } from 'react'
import './recordsPage.css'
import { proxyUrl } from '../ai'
import { clearRecords, comboCandidates, deleteRecord, isOutcome, loadRecords, RECORDS_MAX, setOutcome, TRACKED_MAX } from '../storage/records'
import type { OutcomeResult, ReadingRecord, RecordKind } from '../storage/records'
import { accuracyStats, answeredList, dueList, MIN_JUDGED, pendingList, predictionOf } from '../storage/accuracy'
import type { Tally, Topic, Tracked } from '../storage/accuracy'
import { AiReadingView } from './AiReadingView'
import ComboPicker from './ComboPicker'
import { taiwanDate } from './dateMath'
import { setRealm } from './fx'
import { bgOf, IMAGES } from './images'
import { askedDate, clock, comboPath, comboPathOf, dueText, KIND_NAME, longDate, shortTime } from './recordText'

// 儲存的值 hit／miss／unsure 不變，只有畫面文字
const RESULT_NAME: Record<OutcomeResult, string> = { hit: '說中了', miss: '沒中', unsure: '看不出來' }
const RESULTS = ['hit', 'miss', 'unsure'] as const
const KINDS: RecordKind[] = ['meihua', 'tarot', 'combo']
const TOPIC_ORDER: Topic[] = ['工作', '感情', '錢', '人際', '其他']
const DUE_FIRST = 3 // 一次先列幾筆到期的，答完一筆補一筆
const FIRST = 5 // 問過的事先列幾筆
const MORE = 50 // 每按一次多列幾筆

type Answer = (id: string, r: OutcomeResult) => void

function AnswerButtons({ id, onAnswer, prefix }: { id: string; onAnswer: Answer; prefix: string }) {
  return (
    <div className="ml-rc-an" role="group" aria-label="這個預測準不準">
      {RESULTS.map((r) => <button key={r} type="button" data-testid={`${prefix}-${r}`} onClick={() => onAnswer(id, r)}>{RESULT_NAME[r]}</button>)}
    </div>
  )
}

function DueItem({ t, today, onAnswer }: { t: Tracked; today: string; onAnswer: Answer }) {
  return (
    <li className="ml-rc-du" data-testid="ml-acc-due" data-id={t.rec.id}>
      <p className="ml-v-mu"><span className="ml-v-gd ml-v-bk">{KIND_NAME[t.rec.kind]}</span>{askedDate(t.rec.at)}問的，{dueText(t.prediction.dueDate, today)}</p>
      <h3 data-testid="ml-acc-claim">{t.prediction.claim}</h3>
      <p className="ml-rc-q">你問：{t.rec.question}</p>
      <AnswerButtons id={t.rec.id} onAnswer={onAnswer} prefix="ml-acc" />
    </li>
  )
}

function Pending({ list }: { list: Tracked[] }) {
  return (
    <ul className="ml-rc-pend">
      {list.map((t) => (
        <li key={t.rec.id} data-testid="ml-acc-pending">
          <b className="ml-v-gd">{longDate(t.prediction.dueDate)}</b>
          <div><h3>{t.prediction.claim}</h3><p className="ml-v-mu">{KIND_NAME[t.rec.kind]}，{t.rec.question}</p></div>
        </li>
      ))}
    </ul>
  )
}

const nums = (t: Tally) => `中 ${t.hit}，沒中 ${t.miss}，看不出來 ${t.unsure}`

function StatRows({ rows, testid }: { rows: [string, Tally][]; testid: string }) {
  return (
    <ul className="ml-rc-rows" data-testid={testid}>
      {rows.map(([name, t]) => (
        <li key={name} data-testid="ml-acc-row" data-name={name} data-rate={t.rate ?? ''}>
          <b>{name}</b>
          <span>{t.judged + t.unsure > 0 && nums(t)}</span>
          {t.rate !== null ? <b className="ml-rc-pct">{t.rate}%</b> : <em>{t.judged + t.unsure === 0 ? '還沒有' : `還差 ${MIN_JUDGED - t.judged} 筆`}</em>}
        </li>
      ))}
    </ul>
  )
}

// 右上角的狀態：等你對答案、幾月幾日對答案、已經對過的結果、沒有預測
function stateOf(rec: ReadingRecord, today: string) {
  const p = predictionOf(rec)
  if (!p) return { text: '沒有預測', due: false }
  if (isOutcome(rec.outcome)) return { text: RESULT_NAME[rec.outcome.result], due: false }
  return p.dueDate <= today ? { text: '等你對答案 ›', due: true } : { text: `${longDate(p.dueDate)}對答案`, due: false }
}

function RecordItem({ rec, all, today, onDelete, onAnswer }: { rec: ReadingRecord; all: ReadingRecord[]; today: string; onDelete: (id: string) => void; onAnswer: Answer }) {
  const [confirm, setConfirm] = useState(false)
  const [full, setFull] = useState(false)
  const followups = rec.followups.filter((e) => e.type === 'followup')
  const prediction = predictionOf(rec)
  const state = stateOf(rec, today)
  // 7 天內另一種算法問過同一題：直接給「跟 17:12 的塔羅合看」；其他的從選單挑
  const near = rec.kind === 'combo' || proxyUrl() === '' ? [] : comboCandidates(all, rec)
  const same = near[0]?.same ? near[0].rec : null
  const samePath = same && comboPath(rec, same)
  return (
    <li className="ml-rc-it" data-testid="ml-rec" data-kind={rec.kind}>
      <details>
        <summary>
          <span className="ml-rc-m">
            <span><span className="ml-v-gd ml-v-bk">{KIND_NAME[rec.kind]}</span>{shortTime(rec.at)}</span>
            <span className={state.due ? 'ml-v-gd' : 'ml-rc-st'} data-testid="ml-rec-state">{state.text}</span>
          </span>
          <span className="ml-rc-q" data-testid="ml-rec-q">{rec.question}</span>
          <span className="ml-rc-v" data-testid="ml-rec-verdict">{rec.verdict}</span>
        </summary>
        <div className="ml-rc-in">
          <p className="ml-v-mu" data-testid="ml-rec-title">{[rec.level, rec.title].filter(Boolean).join('，')}</p>
          {prediction && <p data-testid="ml-rec-prediction"><span className="ml-v-gd ml-v-bk">預測</span>{prediction.claim}</p>}
          {state.due && <AnswerButtons id={rec.id} onAnswer={onAnswer} prefix="ml-rec" />}
          {followups.length > 0 && (
            <div data-testid="ml-rec-follow">
              {followups.map((e, k) => (
                <div key={k}><p><span className="ml-v-gd ml-v-bk">你追問</span>{e.q}</p>{e.type === 'followup' && <p>{e.result.text}</p>}</div>
              ))}
            </div>
          )}
          {full && rec.reading && <AiReadingView reading={rec.reading} bare />}
          {!rec.reading && <p className="ml-v-mu">這筆沒有 AI 解讀，只留下範例解讀的一句話。</p>}
          <div className="ml-rc-ac">
            {rec.reading && <button type="button" className="ml-v-ol" data-testid="ml-rec-full" aria-expanded={full} onClick={() => setFull(!full)}>{full ? '收起解讀' : '看完整解讀'}</button>}
            {same && samePath && <a className="ml-v-ol" data-testid="ml-rec-combo-same" href={`#${samePath}`}>跟 {shortTime(same.at).startsWith('今天') ? clock(same.at) : shortTime(same.at)} 的{KIND_NAME[same.kind]}合看</a>}
            {rec.kind !== 'combo' && proxyUrl() !== '' && (!same || near.length > 1) && <ComboPicker fromId={rec.id} kind={rec.kind} label={same ? `挑別筆${KIND_NAME[same.kind]}合看` : undefined} />}
            {rec.kind === 'combo' && rec.sources && <a className="ml-v-ol" data-testid="ml-rec-open-combo" href={`#${comboPathOf(rec.sources[0], rec.sources[1])}`}>打開這次合看</a>}
            {confirm ? (
              <span className="ml-rc-sure">
                <button type="button" className="ml-v-ol ml-v-danger" data-testid="ml-rec-del-yes" onClick={() => onDelete(rec.id)}>確定刪除</button>
                <button type="button" className="ml-v-ol" onClick={() => setConfirm(false)}>取消</button>
              </span>
            ) : (
              <button type="button" className="ml-rc-dl" data-testid="ml-rec-del" onClick={() => setConfirm(true)}>刪除這筆</button>
            )}
          </div>
        </div>
      </details>
    </li>
  )
}

const KEEP_TEXT = `紀錄只存在這台裝置，換瀏覽器或清掉網站資料就會不見。沒預測的最多留 ${RECORDS_MAX} 筆，有預測的 ${TRACKED_MAX} 筆。`

export default function RecordsPage({ view }: { view?: 'due' }) {
  const [list, setList] = useState<ReadingRecord[] | null>(null)
  const [picked, setPicked] = useState<'due' | 'asked' | null>(view ?? null)
  const [kind, setKind] = useState<RecordKind | 'all'>('all')
  const [shown, setShown] = useState(FIRST)
  const [confirmAll, setConfirmAll] = useState(false)
  // 手機先收起來，平板以上直接攤開
  const [topicOpen] = useState(() => window.matchMedia('(min-width: 720px)').matches)
  const today = taiwanDate()

  useEffect(() => { setRealm('east') }, [])
  useEffect(() => {
    let alive = true
    loadRecords().then((v) => { if (alive) setList(v) })
    return () => { alive = false }
  }, [])

  const remove = async (id: string) => { await deleteRecord(id); setList(await loadRecords()) }
  const removeAll = async () => { await clearRecords(); setConfirmAll(false); setList([]) }
  const answer = async (id: string, r: OutcomeResult) => { await setOutcome(id, r); setList(await loadRecords()) }

  const figure = <div className="ml-rc-fig" style={bgOf(IMAGES.recordsFigure)} aria-hidden="true" />
  const title = <h1 className="ml-v-h1 ml-rc-title"><span className="ml-v-ph">孟婆讓人忘<i>，</i></span><span className="ml-v-ph">這裡替你記著<i>。</i></span></h1>
  if (!list) return <section className="ml-v ml-rc" data-testid="ml-records" data-tab="due">{figure}<div className="ml-rc-hd">{title}</div></section>
  if (list.length === 0) {
    return (
      <section className="ml-v ml-rc" data-testid="ml-records" data-tab="due">
        {figure}
        <div className="ml-rc-hd" data-testid="ml-rec-empty">
          {title}
          <h2 className="ml-v-h2">還沒有紀錄</h2>
          <p className="ml-rc-lead">問一件事，這裡就會幫你記下來。到期回來對答案，就知道梅花和塔羅哪個對你比較準。</p>
          <a className="ml-v-btn ml-rc-go" href="#/ask">去問一件事</a>
          <p className="ml-v-mu ml-rc-keep">{KEEP_TEXT}</p>
        </div>
      </section>
    )
  }

  const due = dueList(list, today)
  const pending = pendingList(list, today)
  const answered = answeredList(list)
  const stats = accuracyStats(list)
  const tab = picked ?? (due.length > 0 ? 'due' : 'asked')
  const filtered = kind === 'all' ? list : list.filter((r) => r.kind === kind)
  const rest = Math.min(filtered.length - shown, MORE)
  const noneTracked = due.length + pending.length + answered.length === 0

  return (
    <section className="ml-v ml-rc" data-testid="ml-records" data-tab={tab}>
      {figure}
      <div className="ml-rc-hd">
        {title}
        <div className="ml-v-sg ml-rc-tabs" role="group" aria-label="看哪一邊">
          <button type="button" data-testid="ml-rc-tab-due" aria-pressed={tab === 'due'} onClick={() => setPicked('due')}>對答案（{due.length}）</button>
          <button type="button" data-testid="ml-rc-tab-asked" aria-pressed={tab === 'asked'} onClick={() => setPicked('asked')}>問過的事（{list.length}）</button>
        </div>
        <div className="ml-rc-due" data-testid="ml-accuracy">
          <p className="ml-rc-lead">算完會留一句預測。到期了回來對一下，就知道哪種算法對你比較準。</p>
          {due.length > 0 && (
            <>
              <h2 className="ml-v-h2 ml-rc-mh">到期了，準不準？</h2>
              <p className="ml-v-mu ml-rc-mh">對過答案，就知道哪種算法對你比較準。</p>
              <ul>{due.slice(0, DUE_FIRST).map((t) => <DueItem key={t.rec.id} t={t} today={today} onAnswer={answer} />)}</ul>
              {due.length > DUE_FIRST && <p className="ml-v-mu" data-testid="ml-acc-more">還有 {due.length - DUE_FIRST} 筆也到期了，對完一筆就補上一筆。</p>}
            </>
          )}
          {due.length === 0 && pending.length > 0 && <><h2 className="ml-v-h2">還沒到期</h2><Pending list={pending} /></>}
          {due.length === 0 && pending.length === 0 && (
            <p className="ml-v-mu ml-rc-none" data-testid="ml-acc-empty">{noneTracked ? '還沒有可以對答案的預測。用梅花或塔羅問一件事，AI 解讀完會附一句預測；沒接上 AI 的範例解讀沒有預測。' : '現在沒有等你對答案的預測。'}</p>
          )}
        </div>
      </div>

      <div className="ml-rc-two">
        <div className="ml-rc-asked">
          <h2 className="ml-v-h2 ml-rc-dh">問過的事</h2>
          <div className="ml-v-sg" role="group" aria-label="只看哪一種">
            {(['all', ...KINDS] as const).map((k) => (
              <button key={k} type="button" data-testid={`ml-rc-kind-${k}`} aria-pressed={kind === k} onClick={() => { setKind(k); setShown(FIRST) }}>{k === 'all' ? '全部' : KIND_NAME[k]}</button>
            ))}
          </div>
          <ul data-testid="ml-rec-list">
            {filtered.slice(0, shown).map((r) => <RecordItem key={r.id} rec={r} all={list} today={today} onDelete={remove} onAnswer={answer} />)}
          </ul>
          {filtered.length === 0 && kind !== 'all' && <p className="ml-v-mu ml-rc-none" data-testid="ml-rc-nokind">沒有{KIND_NAME[kind]}的紀錄。</p>}
          {rest > 0 && <button type="button" className="ml-v-ol ml-rc-older" data-testid="ml-rec-older" onClick={() => setShown(shown + MORE)}>看更早的 {rest} 筆</button>}
        </div>
        <div className="ml-rc-stat" data-testid="ml-acc-stats">
          <div>
            <h2 className="ml-v-h2">說中多少</h2>
            <p className="ml-rc-big" data-testid="ml-acc-total">
              <b className={stats.all.rate === null ? 'ml-rc-wait' : undefined}>{stats.all.rate !== null ? `${stats.all.rate}%` : answered.length === 0 ? '還沒有' : `還差 ${MIN_JUDGED - stats.all.judged} 筆`}</b>
              <span>{answered.length > 0 && nums(stats.all)}</span>
            </p>
            <p className="ml-v-mu">說中加沒中滿 {MIN_JUDGED} 筆才算百分比，看不出來的不算。</p>
            <h3 className="ml-rc-k">看算法</h3>
            <StatRows testid="ml-acc-bykind" rows={KINDS.map((k) => [KIND_NAME[k], stats.byKind[k]])} />
            <details className="ml-rc-fold ml-rc-topic" open={topicOpen}>
              <summary><h3 className="ml-rc-k">看題目</h3><span>五種題目 ▾</span></summary>
              <StatRows testid="ml-acc-bytopic" rows={TOPIC_ORDER.map((k) => [k, stats.byTopic[k]])} />
            </details>
          </div>
          <div>
            {due.length > 0 && pending.length > 0 && <><h2 className="ml-v-h2">還沒到期</h2><Pending list={pending} /></>}
            {answered.length > 0 && (
              <details className="ml-rc-fold ml-rc-done" data-testid="ml-acc-done">
                <summary><span className="ml-rc-dl1">看對過的 {answered.length} 筆</span><b className="ml-rc-ml1">已經對過</b><span className="ml-rc-ml1">{answered.length} 筆 ▾</span></summary>
                <ul className="ml-rc-pend">
                  {answered.map((t) => (
                    <li key={t.rec.id} data-testid="ml-acc-answered" data-result={t.rec.outcome?.result}>
                      <b>{RESULT_NAME[t.rec.outcome!.result]}</b>
                      <div><h3>{t.prediction.claim}</h3><p className="ml-v-mu">{KIND_NAME[t.rec.kind]}，{t.rec.question}</p></div>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </div>
      </div>

      <div className="ml-rc-ft">
        <p className="ml-v-mu" data-testid="ml-rec-keep">{KEEP_TEXT}</p>
        {confirmAll ? (
          <span className="ml-rc-sure">
            <button type="button" className="ml-v-ol ml-v-danger" data-testid="ml-rec-clear-yes" onClick={removeAll}>確定全部刪除（{list.length} 筆）</button>
            <button type="button" className="ml-v-ol" onClick={() => setConfirmAll(false)}>取消</button>
          </span>
        ) : (
          <button type="button" className="ml-v-ol ml-v-danger" data-testid="ml-rec-clear" onClick={() => setConfirmAll(true)}>全部刪除</button>
        )}
      </div>
    </section>
  )
}
