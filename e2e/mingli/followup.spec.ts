import { pendingWhenGone, test, watchWrites, expect } from './checks'
import type { Page, Route } from 'playwright/test'
import { BASE, checkContrast, checkLayout, failWrites, fillBirth, getStored, holdWrites, neverMarks, prepare, putStored } from './checks'
import { buildChart } from '../../src/mingli/ziwei/engine'

// 紫微解讀完繼續追問。用 page.route 攔截代理網址，依 request body 的 mode 區分解讀與追問
test.use({ viewport: { width: 390, height: 844 } })

const MOCK_URL = '/__mock-ai'
const HASH = `#/ziwei?d=1990-07-05&t=4&g=${encodeURIComponent('男')}`
const chart = buildChart({ solarDate: '1990-07-05', timeIndex: 4, gender: '男' })
const star = chart.palaces.flatMap((p) => p.majorStars)[0].name
const CARD = { id: 'fu-card-1', title: '追問卡', source: '追問來源' }

const READING = {
  verdict: '這是 AI 寫的一句話',
  tone: '平',
  paragraphs: [{ title: '現在', text: '慢慢來', basis: ['依據甲'], cards: [{ id: 'test-card', title: '測試卡', source: '測試來源' }] }],
  prediction: { claim: '三週內有消息', dueDate: '2099-01-01' },
}
const json = (body: unknown, status = 200) => async (route: Route) => {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}
const answer = (text: string, over: Record<string, unknown> = {}) => ({
  followup: { action: 'answer', text, basis: ['追問依據'], cards: [CARD], ...over },
})

type Body = Record<string, unknown> & { mode?: string; question: string; focus: string; facts: { horoscope?: { date: string; focus: string } }; history: { q: string; a: string }[] }

// 設好攔截：解讀固定成功；追問依序用 followups 裡的回應（用完就重複最後一個）
async function setup(page: Page, followups: ((route: Route) => Promise<void>)[], reading: (route: Route) => Promise<void> = json(READING)) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepare(page)
  await page.addInitScript((url) => {
    (window as unknown as { __MINGLI_AI_URL__: string }).__MINGLI_AI_URL__ = url
  }, MOCK_URL)
  const readings: Body[] = []
  const fups: Body[] = []
  await page.route(`**${MOCK_URL}`, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ai":true,"maintenance":false}' })
    const body = route.request().postDataJSON() as Body
    if (body.mode === 'followup') {
      fups.push(body)
      return followups[Math.min(fups.length - 1, followups.length - 1)](route)
    }
    readings.push(body)
    return reading(route)
  })
  return { readings, fups }
}

async function openWithReading(page: Page) {
  await page.goto(`${BASE}${HASH}`)
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  await expect(page.getByTestId('ml-followup-input')).toHaveCount(0)
  await page.getByTestId('ml-ai-ziwei-btn').click()
  await expect(page.getByTestId('ml-ai-reading')).toBeVisible()
  await expect(page.getByTestId('ml-followup-input')).toBeVisible()
}

async function ask(page: Page, q: string) {
  await page.getByTestId('ml-followup-input').fill(q)
  await page.getByTestId('ml-followup-send').click()
}

test('解讀成功後出現輸入框；空白不能送；answer 顯示回答、依據、知識卡，請求帶 mode／history／facts', async ({ page }) => {
  const { readings, fups } = await setup(page, [json({ ...answer(`看到${star}在命宮`), notice: ['medical'] })])
  await openWithReading(page)
  expect(readings).toHaveLength(1)
  expect(readings[0].mode).toBeUndefined()
  const input = page.getByTestId('ml-followup-input')
  await expect(input).toHaveAttribute('placeholder', '接著問…')
  await expect(page.getByTestId('ml-followup-send')).toBeDisabled()
  await input.fill('   ')
  await expect(page.getByTestId('ml-followup-send')).toBeDisabled()

  await ask(page, '那明年呢')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  const item = page.getByTestId('ml-followup-item')
  await expect(item).toHaveAttribute('data-action', 'answer')
  await expect(item).toContainText('那明年呢')
  await expect(item).toContainText(`看到${star}在命宮`)
  await expect(item.getByTestId('ml-ai-notice')).toContainText('這題涉及健康')
  await expect(item.getByTestId('ml-followup-basis')).toHaveText('依據：追問依據')
  await expect(item.getByTestId('ml-followup-cards')).toHaveText('追問卡')
  await expect(input).toHaveValue('')
  // 解讀還在串的最前面
  await expect(page.getByTestId('ml-followup-thread').getByTestId('ml-ai-reading')).toHaveCount(1)

  expect(fups).toHaveLength(1)
  const b = fups[0]
  expect(b.kind).toBe('ziwei')
  expect(b.mode).toBe('followup')
  expect(b.question).toBe('那明年呢')
  expect(b.tone).toBe('平')
  expect(b.focus).toBe('natal')
  expect(b.facts).toEqual(readings[0].facts)
  expect(b.history).toHaveLength(1)
  expect(b.history[0].q).toBe('整體運勢')
  expect(b.history[0].a).toContain('這是 AI 寫的一句話')
  expect(b.history[0].a).toContain('慢慢來')
  expect(JSON.stringify(b)).not.toContain('1990')

  // 第二則追問：history 變兩筆，舊的在前
  await ask(page, '感情呢')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(2)
  expect(fups[1].history).toHaveLength(2)
  expect(fups[1].history[1]).toEqual({ q: '那明年呢', a: `看到${star}在命宮` })
})

test('cards、refuse 各顯示對', async ({ page }) => {
  await setup(page, [
    json({ followup: { action: 'cards', text: '可以參考這張卡', basis: [], cards: [CARD] } }),
    json({ followup: { action: 'refuse', text: '這個問題不在紫微能回答的範圍' } }),
  ])
  await openWithReading(page)
  await ask(page, '給我卡')
  const first = page.getByTestId('ml-followup-item').nth(0)
  await expect(first).toHaveAttribute('data-action', 'cards')
  await expect(first).toContainText('可以參考這張卡')
  await expect(first.getByTestId('ml-followup-cards')).toHaveText('追問卡')
  await expect(first.getByTestId('ml-followup-basis')).toHaveCount(0)
  await ask(page, '股票漲不漲')
  const second = page.getByTestId('ml-followup-item').nth(1)
  await expect(second).toHaveAttribute('data-action', 'refuse')
  await expect(second).toContainText('這個問題不在紫微能回答的範圍')
  await expect(second.getByTestId('ml-followup-cards')).toHaveCount(0)
})

test('recompute：頁面切到目標層與日期，自動再送一次，第二次的 facts 是新層', async ({ page }) => {
  const { fups } = await setup(page, [
    json({ followup: { action: 'recompute', text: '先幫你切到 2027 年的流年', target: { focus: 'yearly', date: '2027-03-05' } } }),
    json(answer('明年整體平穩')),
  ])
  await openWithReading(page)
  await ask(page, '那明年呢')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(2)
  await expect(page.getByTestId('ml-chart')).toHaveAttribute('data-layer', 'yearly')
  await expect(page.getByTestId('ml-query-date')).toHaveAttribute('data-value', '2027-03-05')
  expect(fups).toHaveLength(2)
  expect(fups[0].focus).toBe('natal')
  expect(fups[0].facts.horoscope).toBeUndefined()
  expect(fups[1].focus).toBe('yearly')
  expect(fups[1].question).toBe('那明年呢')
  expect(fups[1].facts.horoscope?.focus).toBe('yearly')
  expect(fups[1].facts.horoscope?.date).toBe('2027-03-05')
  // 重送時 history 已含那句說明
  expect(fups[1].history.at(-1)).toEqual({ q: '那明年呢', a: '先幫你切到 2027 年的流年' })
  await expect(page.getByTestId('ml-followup-item').nth(0)).toHaveAttribute('data-action', 'recompute')
  await expect(page.getByTestId('ml-followup-item').nth(0)).toContainText('先幫你切到 2027 年的流年')
  await expect(page.getByTestId('ml-followup-item').nth(1)).toHaveAttribute('data-action', 'answer')
})

test('recompute 第二次又回 recompute：只顯示說明，不再送', async ({ page }) => {
  const { fups } = await setup(page, [
    json({ followup: { action: 'recompute', text: '切到明年', target: { focus: 'yearly', date: '2027-03-05' } } }),
    json({ followup: { action: 'recompute', text: '再切到下個月', target: { focus: 'monthly', date: '2027-04-05' } } }),
  ])
  await openWithReading(page)
  await ask(page, '那明年呢')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(2)
  await page.waitForTimeout(800)
  expect(fups).toHaveLength(2)
  await expect(page.getByTestId('ml-followup-item').nth(1)).toHaveAttribute('data-action', 'recompute')
  await expect(page.getByTestId('ml-followup-item').nth(1)).toContainText('再切到下個月')
  await expect(page.getByTestId('ml-followup-send')).toBeDisabled() // 輸入框已清空
  await expect(page.getByTestId('ml-ai-loading')).toHaveCount(0)
})

test('追問回 selfharm 婉拒：顯示 1925，不進對話串', async ({ page }) => {
  await setup(page, [json({ refusal: { kind: 'selfharm', message: '我們很在意你。安心專線 1925，生命線 1995。' } })])
  await openWithReading(page)
  await ask(page, '不想活了')
  await expect(page.getByTestId('ml-ai-refusal')).toContainText('1925')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
  await expect(page.getByTestId('ml-followup-error')).toHaveCount(0)
})

test('追問失敗（格式不對）：顯示錯誤與 1925 專線，問題保留可重送，之後成功', async ({ page }) => {
  await setup(page, [json({ followup: { action: 'answer', text: '一定會成功', basis: [], cards: [CARD] } }), json(answer('這次好了'))])
  await openWithReading(page)
  await ask(page, '會成功嗎')
  await expect(page.getByTestId('ml-followup-error')).toHaveText('AI 暫時無法回答，稍後再試')
  await expect(page.getByTestId('ml-ai-help')).toContainText('1925')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
  await expect(page.getByTestId('ml-followup-input')).toHaveValue('會成功嗎')
  await page.getByTestId('ml-followup-send').click()
  await expect(page.getByTestId('ml-followup-item')).toContainText('這次好了')
  await expect(page.getByTestId('ml-followup-error')).toHaveCount(0)
  await expect(page.getByTestId('ml-ai-help')).toHaveCount(0)
})

test.describe(() => {
  test.use({ consoleAllow: [/status of 429/] })
  test('追問 429：講清楚是次數用完並附 1925，問題保留', async ({ page }) => {
    await setup(page, [json({ error: 'x' }, 429)])
    await openWithReading(page)
    await ask(page, '那明年呢')
    await expect(page.getByTestId('ml-followup-error')).toHaveText('今天的 AI 次數用完了，台灣時間午夜重置')
    await expect(page.getByTestId('ml-ai-help')).toContainText('1925')
    await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
    await expect(page.getByTestId('ml-followup-input')).toHaveValue('那明年呢')
  })
})

test('送出中停用並顯示讀取中', async ({ page }) => {
  await setup(page, [async (route) => { await new Promise((r) => setTimeout(r, 600)); await json(answer('慢慢回'))(route) }])
  await openWithReading(page)
  await ask(page, '問個問題')
  await expect(page.getByTestId('ml-ai-loading')).toBeVisible()
  await expect(page.getByTestId('ml-followup-send')).toBeDisabled()
  await expect(page.getByTestId('ml-followup-item')).toContainText('慢慢回')
  await expect(page.getByTestId('ml-ai-loading')).toHaveCount(0)
})

test('重新整理後整串還在，輸入框還在且能接著問；新解讀加到同一串後面', async ({ page }) => {
  const { fups } = await setup(page, [json(answer('第一則回答')), json(answer('第二則回答'))])
  await openWithReading(page)
  await ask(page, '第一問')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await page.reload()
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  await expect(page.getByTestId('ml-followup-thread').getByTestId('ml-ai-reading')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-item')).toContainText('第一則回答')
  await ask(page, '第二問')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(2)
  expect(fups[1].history).toHaveLength(2)
  expect(fups[1].history[0].q).toBe('整體運勢')
  expect(fups[1].history[1].q).toBe('第一問')
  // 按「重新解讀」：新解讀接在後面，舊的留著
  await page.getByTestId('ml-ai-ziwei-again').click()
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(2)
  await expect(page.getByTestId('ml-followup-thread').locator(':scope > *').last().getByTestId('ml-ai-reading')).toHaveCount(1)
  await page.reload()
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(2)
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(2)
})

test('「清除對話」清掉整串，重新整理也不會回來', async ({ page }) => {
  await setup(page, [json(answer('回答'))])
  await openWithReading(page)
  await ask(page, '問')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await page.getByTestId('ml-followup-clear').click()
  await expect(page.getByTestId('ml-followup-thread')).toHaveCount(0)
  await expect(page.getByTestId('ml-followup-input')).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  // 等本機紀錄讀完再查，不然還沒讀出來就會誤判「沒有對話」
  await expect(page.locator('[data-followup-loaded="true"]')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-thread')).toHaveCount(0)
  await expect(page.getByTestId('ml-followup-input')).toHaveCount(0)
})

test('重新整理後：同一題的解讀還在、按鈕是「重新解讀」、不叫 AI；換一層、換問題、寫了近況才出現「問」', async ({ page }) => {
  const { readings } = await setup(page, [json(answer('回答'))])
  await openWithReading(page)
  const btn = page.getByTestId('ml-ai-ziwei-btn'), again = page.getByTestId('ml-ai-ziwei-again')
  await expect(again).toHaveText('重新解讀')
  await page.reload()
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(1)
  await expect(again).toBeVisible()
  await expect(btn).toHaveCount(0)
  // 在問題欄按 Enter 不會重叫
  await page.getByTestId('ml-ziwei-question').press('Enter')
  await page.getByTestId('ml-layer-yearly').click()
  await expect(btn).toBeVisible()
  await page.getByTestId('ml-layer-natal').click()
  await expect(again).toBeVisible()
  await page.getByTestId('ml-ziwei-question').fill('適合換工作嗎')
  await expect(btn).toBeVisible()
  await page.getByTestId('ml-ziwei-question').fill('')
  await expect(again).toBeVisible()
  await page.getByTestId('ml-context-open').click()
  await page.getByTestId('ml-context-input').fill('剛搬家')
  await expect(btn).toBeVisible()
  expect(readings).toHaveLength(1)
  // 帶近況問過，重新整理後近況空白，一樣認得；存的東西沒有近況原文
  await btn.click()
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(2)
  await expect(again).toBeVisible()
  expect(JSON.stringify(await getStored(page, 'ml-followup:1990-07-05|男|4'))).not.toContain('剛搬家')
  await page.reload()
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(2)
  await expect(again).toBeVisible()
  expect(readings).toHaveLength(2)
})

test('被婉拒後改了近況或問題：婉拒的訊息收起來、可以再問；改回去還是看得到，不重叫', async ({ page }) => {
  const { readings } = await setup(page, [json(answer('回答'))], json({ refusal: { kind: 'selfharm', message: '先照顧自己，安心專線 1925 隨時有人在。' } }))
  await page.goto(`${BASE}${HASH}`)
  const btn = page.getByTestId('ml-ai-ziwei-btn'), refused = page.getByTestId('ml-ai-refusal')
  await btn.click()
  await expect(refused).toContainText('1925')
  await expect(btn).toHaveCount(0)
  await page.getByTestId('ml-context-open').click()
  await page.getByTestId('ml-context-input').fill('剛搬家')
  await expect(btn).toBeVisible()
  await expect(refused).toHaveCount(0)
  await page.getByTestId('ml-context-input').fill('')
  await expect(refused).toContainText('1925')
  await page.getByTestId('ml-ziwei-question').fill('適合換工作嗎')
  await expect(btn).toBeVisible()
  expect(readings).toHaveLength(1)
})

// 後端回「換時間」、存檔卡在一半的時候按清除或離開：不可以再送第二次
for (const how of ['按清除對話', '離開頁面'] as const) {
  test(`recompute 存檔還沒完成就${how}：AI 追問只有 1 次，層不變`, async ({ page }) => {
    const { hold, held } = await holdWrites(page, 'ml-followup:')
    const { fups } = await setup(page, [
      json({ followup: { action: 'recompute', text: '先幫你切到 2027 年的流年', target: { focus: 'yearly', date: '2027-03-05' } } }),
      json(answer('不該出現的第二次')),
    ])
    await openWithReading(page)
    await hold(true)
    await ask(page, '明年呢')
    await expect.poll(held).toBe(1)
    if (how === '按清除對話') await page.getByTestId('ml-followup-clear').click()
    else {
      await page.evaluate(() => { location.hash = '#/ask' })
      await expect(page.getByTestId('ml-chart')).toHaveCount(0)
    }
    await hold(false)
    if (how === '按清除對話') {
      await expect(page.getByTestId('ml-ai-reading')).toHaveCount(0)
      await page.waitForTimeout(300)
      await expect(page.getByTestId('ml-layer-natal')).toHaveAttribute('aria-pressed', 'true')
      expect(await getStored(page, 'ml-followup:1990-07-05|男|4') ?? []).toEqual([])
    } else await page.waitForTimeout(300)
    expect(fups).toHaveLength(1)
  })
}

test('清除對話還沒刪完就送追問或重新問：追問不送出，新的解讀留得住，清掉的不會回來', async ({ page }) => {
  const { hold, held } = await holdWrites(page, 'ml-followup:')
  const { readings, fups } = await setup(page, [json(answer('舊的回答')), json(answer('新的回答'))])
  await openWithReading(page)
  await ask(page, '舊的問題')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await hold(true)
  await page.getByTestId('ml-followup-clear').click()
  await expect.poll(held).toBe(1)
  await ask(page, '清除中的問題')
  await page.waitForTimeout(200)
  await hold(false)
  await expect(page.getByTestId('ml-followup-thread')).toHaveCount(0)
  expect(fups).toHaveLength(1)
  await page.getByTestId('ml-ai-ziwei-btn').click()
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(1)
  await page.reload()
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
  expect(readings).toHaveLength(2)
})

test('舊版存的對話串（沒有近況欄位）：照樣讀得到，一筆不少，同一題顯示「重新解讀」', async ({ page }) => {
  const { readings } = await setup(page, [json(answer('回答'))])
  await page.goto(BASE)
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).length)).toBeGreaterThan(0)
  const old = [{ type: 'reading', q: '', layer: 'yearly', date: '2026-04-20', reading: READING }, { type: 'followup', q: '舊的追問', layer: 'yearly', date: '2026-04-20', result: answer('舊的回答').followup }]
  await putStored(page, { 'ml-followup:1990-07-05|男|4': old })
  await page.clock.setFixedTime(new Date('2026-06-01T12:00:00+08:00'))
  await page.goto(`${BASE}${HASH}`)
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-item')).toContainText('舊的回答')
  await expect(page.getByTestId('ml-ai-ziwei-btn')).toBeVisible() // 本命那一層還沒問過
  await page.getByTestId('ml-layer-yearly').click()
  await expect(page.getByTestId('ml-ai-ziwei-again')).toBeVisible() // 同一個流年問過了，換一天也認得
  await page.getByTestId('ml-layer-monthly').click()
  await expect(page.getByTestId('ml-ai-ziwei-btn')).toBeVisible()
  expect(readings).toHaveLength(0)
  expect(await getStored(page, 'ml-followup:1990-07-05|男|4')).toEqual(old)
})

test.describe('解讀失敗過', () => {
  test.use({ consoleAllow: [/status of 502/] })
  test('切層、切分頁來回 10 次：不按按鈕就不再叫 AI', async ({ page }) => {
    const { readings } = await setup(page, [json(answer('回答'))], json({ error: 'x' }, 502))
    await page.goto(BASE)
    await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).length)).toBeGreaterThan(0)
    await putStored(page, { 'ml-person': { current: { date: '1990-07-05', clock: '08:15', timeIndex: 4, gender: '男', cityId: 'taipei' }, others: [] } })
    await page.goto(`${BASE}#/ziwei`)
    const btn = page.getByTestId('ml-ai-ziwei-btn')
    await btn.click()
    await expect(page.getByTestId('ml-ai-error')).toBeVisible()
    await page.getByTestId('ml-layer-yearly').click()
    await btn.click()
    await expect(page.getByTestId('ml-ai-error')).toBeVisible()
    for (let i = 0; i < 10; i++) {
      for (const l of ['natal', 'monthly', 'yearly', 'natal']) {
        await page.getByTestId(`ml-layer-${l}`).click()
        await expect(btn).toBeVisible()
      }
      if (i % 2) {
        await page.getByTestId('ml-me-bazi').click()
        await expect(page.getByTestId('ml-bz-judge')).toBeVisible()
        await page.getByTestId('ml-me-ziwei').click()
        await expect(btn).toBeVisible()
      }
    }
    expect(readings).toHaveLength(2)
  })
})

test('「清除對話」：畫面清掉的時候，存的已經刪完', async ({ page }) => {
  await watchWrites(page)
  await setup(page, [json(answer('回答'))])
  await openWithReading(page)
  await ask(page, '問')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  expect(await pendingWhenGone(page, 'ml-followup-item', () => page.getByTestId('ml-followup-clear').click())).toBe(0)
})

test('「刪除生日」一起清掉這張盤的對話', async ({ page }) => {
  await setup(page, [json(answer('回答'))])
  await openWithReading(page)
  await ask(page, '問')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await page.getByTestId('ml-clear-birth').click()
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
  await page.reload() // 網址仍帶同一組生辰
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  await expect(page.locator('[data-followup-loaded="true"]')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-thread')).toHaveCount(0)
  await expect(page.getByTestId('ml-followup-input')).toHaveCount(0)
  await expect(page.getByTestId('ml-ai-ziwei-btn')).toBeVisible()
})

// 下面用存在裝置裡的生日（虛構），不是網址帶的
const PERSON = { date: '1990-05-15', clock: '08:30', timeIndex: 4, gender: '女', cityId: 'taipei' }
const threads = (page: Page) => page.evaluate(() => new Promise<string[]>((done, fail) => {
  const req = indexedDB.open('keyval-store')
  req.onerror = () => fail(req.error)
  req.onsuccess = () => {
    const all = req.result.transaction('keyval').objectStore('keyval').getAllKeys()
    all.onsuccess = () => { req.result.close(); done(all.result.map(String).filter((k) => k.startsWith('ml-followup:'))) }
  }
}))
async function openSaved(page: Page) {
  await page.goto(BASE)
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).length)).toBeGreaterThan(0)
  await putStored(page, { 'ml-person': { current: PERSON, others: [] } })
  await page.goto(`${BASE}#/ziwei`)
  await page.reload()
  await page.getByTestId('ml-ai-ziwei-btn').click()
  await expect(page.getByTestId('ml-ai-reading')).toBeVisible()
}
async function secondTab(page: Page) {
  const tab = await page.context().newPage()
  await setup(tab, [json(answer('乙分頁的回答'))])
  await tab.goto(`${BASE}#/ziwei`)
  await expect(tab.getByTestId('ml-ai-reading')).toBeVisible()
  return tab
}

test('問過紫微、改成別的生日、再刪除生日：以前那個生日的對話也不留，重填也沒有', async ({ page }) => {
  await setup(page, [json(answer('回答'))])
  await openSaved(page)
  await ask(page, '問')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  expect(await threads(page)).toHaveLength(1)
  await page.getByTestId('ml-redo').click()
  await fillBirth(page, { date: '1941-01-01', clock: '00:30' })
  await page.getByTestId('ml-make-chart').click()
  await expect(page.locator('[data-followup-loaded="true"]')).toHaveCount(1)
  await page.getByTestId('ml-clear-birth').click()
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
  expect(await threads(page)).toEqual([])
  await fillBirth(page, { date: PERSON.date, clock: PERSON.clock, gender: '女' })
  await page.getByTestId('ml-make-chart').click()
  await expect(page.locator('[data-followup-loaded="true"]')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-thread')).toHaveCount(0)
})

test('兩個分頁同一張盤：一頁刪除生日後，另一頁追問、重新解讀都不會把生日寫回去', async ({ page }) => {
  await setup(page, [json(answer('回答'))])
  await openSaved(page)
  const tab = await secondTab(page)
  await page.getByTestId('ml-clear-birth').click()
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
  expect(await threads(page)).toEqual([])
  await ask(tab, '另一頁的問題')
  await expect(tab.getByTestId('ml-followup-item')).toHaveCount(1) // 額度用掉了，那一頁還是看得到
  expect(await threads(page)).toEqual([])
  await tab.getByTestId('ml-ai-ziwei-again').click()
  await expect(tab.getByTestId('ml-ai-reading')).toHaveCount(2)
  expect(await threads(page)).toEqual([])
})

test('全新裝置、記號永遠寫不進去：一頁刪除生日，另一頁再解讀、追問，都不會把生日寫回去', async ({ page }) => {
  await neverMarks(page)
  await setup(page, [json(answer('回答'))])
  await page.goto(BASE)
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).length)).toBeGreaterThan(0)
  await putStored(page, { 'ml-person': { current: PERSON, others: [] } })
  await page.goto(`${BASE}#/ziwei`)
  await page.reload()
  await expect(page.locator('[data-followup-loaded="true"]')).toHaveCount(1)
  const tab = await page.context().newPage()
  await setup(tab, [json(answer('乙分頁的回答'))])
  await tab.goto(`${BASE}#/ziwei`)
  await expect(tab.locator('[data-followup-loaded="true"]')).toHaveCount(1)
  await page.getByTestId('ml-clear-birth').click()
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
  await tab.getByTestId('ml-ai-ziwei-btn').click()
  await expect(tab.getByTestId('ml-ai-reading')).toBeVisible()
  await ask(tab, '另一頁的問題')
  await expect(tab.getByTestId('ml-followup-item')).toHaveCount(1)
  expect(await threads(page)).toEqual([])
  expect(await getStored(page, 'ml-person')).toBeFalsy()
})

test('第一則回答沒存進去、第二則存成功：兩則都在，第三次提問的前後文兩則都有', async ({ page }) => {
  const fail = await failWrites(page, 'ml-followup:')
  const { fups } = await setup(page, [json(answer('回答一')), json(answer('回答二')), json(answer('回答三'))])
  await openWithReading(page)
  const items = page.getByTestId('ml-followup-item')
  await fail(1)
  await ask(page, '第一題')
  await expect(items).toHaveCount(1)
  await ask(page, '第二題')
  await expect(items).toHaveCount(2)
  await expect(items.nth(0)).toContainText('回答一')
  await expect(items.nth(1)).toContainText('回答二')
  await ask(page, '第三題')
  await expect(items).toHaveCount(3)
  expect(fups[2].history.map((h) => h.q).slice(1)).toEqual(['第一題', '第二題'])
  await page.reload()
  await expect(items).toHaveCount(3)
})

test('「清除對話」沒清成功：對話留著並說明，再按一次成功就清掉，重新整理也沒有', async ({ page }) => {
  const fail = await failWrites(page, 'ml-followup:')
  await setup(page, [json(answer('回答'))])
  await openWithReading(page)
  await ask(page, '第一題')
  const items = page.getByTestId('ml-followup-item'), failed = page.getByTestId('ml-followup-clear-failed')
  await expect(items).toHaveCount(1)
  await fail(99)
  await page.getByTestId('ml-followup-clear').click()
  await expect(failed).toHaveText('這次沒清成功，再按一次。')
  await expect(items).toHaveCount(1)
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(1)
  expect(await checkLayout(page)).toEqual([])
  expect(await checkContrast(page, '.ml-followup')).toEqual([])
  await fail(0)
  await page.getByTestId('ml-followup-clear').click()
  await expect(items).toHaveCount(0)
  await expect(failed).toHaveCount(0)
  await page.reload()
  await expect(page.locator('[data-followup-loaded="true"]')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-thread')).toHaveCount(0)
})

test('兩個分頁同一張盤各問一題：重新整理後兩則都在；在一邊清除後，兩則都沒了', async ({ page }) => {
  await setup(page, [json(answer('甲分頁的回答'))])
  await openSaved(page)
  const tab = await secondTab(page)
  await ask(page, '甲分頁的問題')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await ask(tab, '乙分頁的問題')
  await expect(tab.getByTestId('ml-followup-item').filter({ hasText: '乙分頁的回答' })).toHaveCount(1)
  for (const p of [page, tab]) {
    await p.reload()
    await expect(p.getByTestId('ml-followup-item')).toHaveCount(2)
    await expect(p.getByTestId('ml-followup-item').nth(0)).toContainText('甲分頁的回答')
    await expect(p.getByTestId('ml-followup-item').nth(1)).toContainText('乙分頁的回答')
  }
  await tab.getByTestId('ml-followup-clear').click()
  await expect(tab.getByTestId('ml-followup-item')).toHaveCount(0)
  await ask(page, '清掉以後的問題')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(3)
  expect(await threads(page)).toEqual([]) // 另一頁清掉了，不會又寫回來
  await page.reload()
  await expect(page.locator('[data-followup-loaded="true"]')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
})

for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
  test(`${width} 寬：有對話串時沒有橫向捲動，輸入框與送出鈕點擊區 44px 以上`, async ({ page }) => {
    await setup(page, [json(answer(`看到${star}在命宮，慢慢來`))])
    await page.setViewportSize({ width, height })
    await openWithReading(page)
    await ask(page, '那明年呢，感情那段再講細一點')
    await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
    await page.getByTestId('ml-followup-input').fill('下一個問題')
    // 固定捲到追問區的底：停在它剛從畫面下緣露出來的地方時，輸入列本來就還沒完全進畫面，量了會偶爾失敗
    await page.locator('.ml-followup').evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }))
    for (const id of ['ml-followup-input', 'ml-followup-send', 'ml-followup-clear']) {
      const box = await page.getByTestId(id).boundingBox()
      expect(box!.height, `${width} ${id} 高`).toBeGreaterThanOrEqual(44)
      expect(box!.width, `${width} ${id} 寬`).toBeGreaterThanOrEqual(44)
    }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(over, `${width} 橫向捲動`).toBeLessThanOrEqual(0)
    expect(await checkLayout(page), `${width} 版面`).toEqual([])
  })
}
