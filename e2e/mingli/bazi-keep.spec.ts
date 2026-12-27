import type { Page, Route } from 'playwright/test'
import { BASE, SIZES, checkContrast, checkLayout, expect, failWrites, fillBirth, getStored, holdWrites, neverMarks, pendingWhenGone, prepare, putStored, test, watchWrites } from './checks'

// 八字的 AI 解讀存在這台裝置：重新整理、切分頁都看得到同一份，只有按按鈕才叫 AI（虛構生辰；AI 用 page.route 假的回應）
const MOCK_URL = '/__mock-ai'
const PERSON = { date: '1990-05-15', clock: '08:30', timeIndex: 4, gender: '女', cityId: 'taipei' }
const OTHER = { date: '1941-01-01', clock: '00:30', timeIndex: 0, gender: '女', cityId: 'taipei' }
const card = [{ id: 'B題-工作', title: '看工作先看什麼', source: '本站整理' }]
type Body = { mode?: string; tone: string; context?: string; facts: { topic: string; luck?: { ganzhi: string }; year: { level: string } } }
type Mode = 'ok' | 'fail' | 'limit' | 'refuse' | 'hold'

// 第 n 次叫 AI 就寫「第 n 份」，看得出有沒有重寫
// say：解讀、回答裡多寫的一句
type Ai = { mode: Mode; sent: Body[]; held: ((as?: Mode) => Promise<void>)[]; say?: string }
// 掛上假的 AI；同一組 ai 可以掛在好幾個分頁
async function wire(page: Page, ai: Ai) {
  await page.clock.setFixedTime(new Date('2026-06-01T12:00:00+08:00'))
  await page.addInitScript((u) => { (window as unknown as { __MINGLI_AI_URL__: string }).__MINGLI_AI_URL__ = u }, MOCK_URL)
  await page.route(`**${MOCK_URL}`, async (route: Route) => {
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (route.request().method() === 'GET') return json(200, { ai: true, maintenance: false })
    const b = route.request().postDataJSON() as Body
    ai.sent.push(b)
    const n = ai.sent.length
    const ok = () => json(200, b.mode === 'followup'
      ? { followup: { action: 'answer', text: `第 ${n} 次回答，先把手上的事做完。${ai.say ?? ''}`, basis: ['日主'], cards: card } }
      : { verdict: `第 ${n} 份：先挑一件事做完`, tone: b.tone, paragraphs: [{ title: b.facts.topic, text: `這是${b.facts.topic}的第 ${n} 份解讀。${ai.say ?? ''}`, basis: ['日主'], cards: card }], prediction: { claim: '一個月內可以回頭看看', dueDate: '2099-01-01' } })
    const send = (mode: Mode) => {
    if (mode === 'fail') return json(502, { error: 'x' })
    if (mode === 'limit') return json(429, { error: 'x' })
    if (mode === 'refuse') return json(200, { refusal: { kind: 'selfharm', message: '先照顧自己，安心專線 1925 隨時有人在。' } })
    return ok()
    }
    if (ai.mode === 'hold') { ai.held.push((as = 'ok') => send(as)); return }
    return send(ai.mode)
  })
}
async function setup(page: Page, person: object | null = PERSON) {
  const ai: Ai = { mode: 'ok', sent: [], held: [] }
  await wire(page, ai)
  await page.goto(BASE)
  // 等首頁把資料庫建好再放資料進去
  if (person) await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).length)).toBeGreaterThan(0)
  if (person) await putStored(page, { 'ml-person': { current: person, others: [] } })
  await page.goto(`${BASE}#/bazi`)
  await page.reload()
  return ai
}
const box = (page: Page) => page.getByTestId('ml-bz-ai')
const ready = (page: Page) => expect(box(page)).toHaveAttribute('data-loaded', 'true')
const reading = (page: Page) => box(page).getByTestId('ml-ai-reading')
const go = (page: Page) => page.getByTestId('ml-bz-ai-go')
const again = (page: Page) => page.getByTestId('ml-bz-ai-again')
const topic = (page: Page, t: string) => page.getByTestId(`ml-bz-topic-${t}`).click()
const follow = async (page: Page, q: string) => {
  await page.getByTestId('ml-followup-input').fill(q)
  await page.getByTestId('ml-followup-send').click()
}
const storedKeys = (page: Page) => page.evaluate(() => new Promise<string[]>((done, fail) => {
  const req = indexedDB.open('keyval-store')
  req.onerror = () => fail(req.error)
  req.onsuccess = () => {
    const all = req.result.transaction('keyval').objectStore('keyval').getAllKeys()
    all.onsuccess = () => { req.result.close(); done(all.result.map(String)) }
  }
}))
const aiKeys = async (page: Page) => (await storedKeys(page)).filter((k) => k.startsWith('ml-bazi-ai:'))

test.use({ viewport: { width: 390, height: 844 } })
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepare(page)
})

test('重新整理、切到紫微星盤再回來、關掉分頁再開：解讀和追問一字不差，AI 只叫過一次解讀', async ({ page, context }) => {
  const ai = await setup(page)
  await topic(page, '工作')
  await go(page).click()
  await expect(reading(page)).toContainText('第 1 份')
  const text = await reading(page).innerText()
  await expect(page.getByTestId('ml-bz-ai-date')).toHaveText('上次解讀：2026 年 6 月 1 日')
  const same = async () => {
    await ready(page)
    await topic(page, '工作')
    await expect(reading(page)).toBeVisible()
    expect(await reading(page).innerText()).toBe(text)
  }
  await page.reload(); await same()
  for (const id of ['ziwei', 'astro']) {
    await page.getByTestId(`ml-me-${id}`).click()
    await expect(box(page)).toHaveCount(0)
    await page.getByTestId('ml-me-bazi').click()
    await same()
  }
  expect(ai.sent).toHaveLength(1)
  await follow(page, '那我該怎麼做')
  await expect(page.getByTestId('ml-followup-item')).toContainText('第 2 次回答')
  await page.reload(); await same()
  await expect(page.getByTestId('ml-followup-item')).toContainText('第 2 次回答')
  // 追問接著問：帶得到上次的解讀與對話
  await follow(page, '再說細一點')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(2)
  expect((ai.sent[2] as unknown as { history: { q: string }[] }).history.map((h) => h.q)).toEqual(['我適合什麼樣的工作方式？', '那我該怎麼做'])
  const tab = await context.newPage()
  await page.close()
  await tab.goto(`${BASE}#/bazi`)
  expect((await aiKeys(tab)).length).toBe(1)
  expect(ai.sent).toHaveLength(3)
})

test('按「重新解讀」才會再叫 AI：成功才換掉舊的、追問從頭開始', async ({ page }) => {
  const ai = await setup(page)
  await go(page).click()
  await follow(page, '那我該怎麼做')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await page.clock.setFixedTime(new Date('2026-06-02T12:00:00+08:00'))
  await again(page).click()
  await expect(reading(page)).toContainText('第 3 份')
  await expect(page.getByTestId('ml-bz-ai-date')).toHaveText('上次解讀：2026 年 6 月 2 日')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
  await page.reload()
  await expect(reading(page)).toContainText('第 3 份')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
  expect(ai.sent).toHaveLength(3)
  expect(await aiKeys(page)).toHaveLength(1)
})

test.describe('重新解讀沒成功', () => {
  test.use({ consoleAllow: [/status of (429|502)/] })
  for (const [mode, seen] of [['fail', 'ml-bz-ai-error'], ['limit', 'ml-bz-ai-error'], ['refuse', 'ml-ai-refusal']] as const) {
    test(`${mode}：舊的解讀還在，重新整理後也還在`, async ({ page }) => {
      const ai = await setup(page)
      await go(page).click()
      await expect(reading(page)).toContainText('第 1 份')
      ai.mode = mode
      await again(page).click()
      await expect(page.getByTestId(seen)).toBeVisible()
      await expect(reading(page)).toContainText('第 1 份')
      await page.reload()
      await expect(reading(page)).toContainText('第 1 份')
      await expect(page.getByTestId(seen)).toHaveCount(0)
      expect(ai.sent).toHaveLength(2)
    })
    test(`第一次就${mode}：不存，重新整理後回到按鈕，不自己重送`, async ({ page }) => {
      const ai = await setup(page)
      ai.mode = mode
      await go(page).click()
      await expect(page.getByTestId(seen)).toBeVisible()
      expect(await aiKeys(page)).toEqual([])
      await topic(page, '錢'); await topic(page, '個性')
      await page.reload()
      await expect(go(page)).toBeVisible()
      expect(ai.sent).toHaveLength(1)
    })
  }
})

test('五個主題各存各的；別步大運也各存各的', async ({ page }) => {
  const ai = await setup(page)
  const topics = ['個性', '工作', '錢', '感情', '人際']
  for (const [i, t] of topics.entries()) {
    await topic(page, t)
    await expect(reading(page)).toHaveCount(0)
    await go(page).click()
    await expect(reading(page)).toContainText(`這是${t}的第 ${i + 1} 份解讀`)
  }
  await page.reload()
  await ready(page)
  for (const [i, t] of topics.entries()) {
    await topic(page, t)
    await expect(reading(page)).toContainText(`這是${t}的第 ${i + 1} 份解讀`)
  }
  await page.getByTestId('ml-bz-step').nth(4).click()
  await expect(reading(page)).toHaveCount(0)
  await expect(go(page)).toBeVisible()
  expect(ai.sent).toHaveLength(5)
})

test('補充近況：只存雜湊不存原文；重新打開（近況空白）找得到最近一次；改近況才回到按鈕', async ({ page }) => {
  const ai = await setup(page)
  await page.getByTestId('ml-context-open').click()
  const input = page.getByTestId('ml-context-input')
  await input.fill('剛換工作，還在適應')
  await go(page).click()
  await expect(reading(page)).toContainText('第 1 份')
  const keys = await aiKeys(page)
  expect(JSON.stringify([keys, await getStored(page, keys[0])])).not.toContain('剛換工作')
  await input.fill('準備搬家')
  await expect(go(page)).toBeVisible()
  await input.fill('剛換工作，還在適應')
  await expect(reading(page)).toContainText('第 1 份')
  await input.fill('準備搬家')
  await page.clock.setFixedTime(new Date('2026-06-03T12:00:00+08:00'))
  await go(page).click()
  await expect(reading(page)).toContainText('第 2 份')
  await page.reload()
  await expect(reading(page)).toContainText('第 2 份')
  await expect(page.getByTestId('ml-bz-ai-date')).toHaveText('上次解讀：2026 年 6 月 3 日')
  expect(ai.sent.map((b) => b.context)).toEqual(['剛換工作，還在適應', '準備搬家'])
})

test('換流年（過了立春）：不自動重叫，回到按鈕由使用者按', async ({ page }) => {
  const ai = await setup(page)
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  await page.clock.setFixedTime(new Date('2027-01-10T12:00:00+08:00'))
  await page.reload()
  await expect(reading(page)).toContainText('第 1 份') // 還沒立春，同一個流年
  await page.clock.setFixedTime(new Date('2027-03-01T12:00:00+08:00'))
  await page.reload()
  await expect(go(page)).toBeVisible()
  await expect(reading(page)).toHaveCount(0)
  expect(ai.sent).toHaveLength(1)
})

test('換生辰只看得到自己的；刪除生日後解讀與追問都查不到，等到一半的回答也不會寫回來', async ({ page }) => {
  const ai = await setup(page)
  await go(page).click()
  await follow(page, '那我該怎麼做')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await page.getByTestId('ml-bz-redo').click()
  await fillBirth(page, { date: OTHER.date, clock: OTHER.clock })
  await page.getByTestId('ml-make-chart').click()
  await ready(page)
  await expect(go(page)).toBeVisible()
  await expect(reading(page)).toHaveCount(0)
  await go(page).click()
  await expect(reading(page)).toContainText('第 3 份')
  await page.getByTestId('ml-bz-redo').click()
  await fillBirth(page, { date: PERSON.date, clock: PERSON.clock })
  await page.getByTestId('ml-make-chart').click()
  await expect(reading(page)).toContainText('第 1 份')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  expect(await aiKeys(page)).toHaveLength(2)
  // 正在等另一個主題的回答時刪除
  ai.mode = 'hold'
  await topic(page, '錢')
  await go(page).click()
  await expect.poll(() => ai.held.length).toBe(1)
  await page.getByTestId('ml-bz-clear').click()
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
  expect(await aiKeys(page)).toEqual([])
  await ai.held[0]()
  await page.waitForTimeout(300)
  expect(await aiKeys(page)).toEqual([])
  expect((await storedKeys(page)).filter((k) => /1990|1941/.test(k))).toEqual([])
})

test('切主題、切大運、切分頁來回 10 次，沒按按鈕就不叫 AI（失敗過的、寫好的、沒寫過的都一樣）', async ({ page }) => {
  const ai = await setup(page)
  await topic(page, '工作')
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  await topic(page, '錢')
  await page.route(`**${MOCK_URL}`, (route) => { if (route.request().method() === 'GET') return route.fallback(); ai.sent.push(route.request().postDataJSON() as Body); return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }) })
  await go(page).click()
  await expect(page.getByTestId('ml-bz-ai-error')).toBeVisible()
  expect(ai.sent).toHaveLength(2)
  for (let i = 0; i < 10; i++) {
    for (const t of ['工作', '錢', '感情']) await topic(page, t)
    await topic(page, '錢')
    await page.getByTestId('ml-bz-step').nth(4).click()
    await page.getByTestId('ml-bz-step').nth(3).click()
    await page.getByTestId('ml-bz-step').nth(0).click()
    await page.locator('[data-testid=ml-bz-step][data-now]').click()
    await page.getByTestId(i % 2 ? 'ml-me-ziwei' : 'ml-me-astro').click()
    await expect(box(page)).toHaveCount(0)
    await page.getByTestId('ml-me-bazi').click()
    await ready(page)
  }
  await topic(page, '工作')
  await expect(reading(page)).toContainText('第 1 份')
  expect(ai.sent).toHaveLength(2)
})

test('等解讀時切到別的分頁：不重叫，回來接著等，寫好就存起來', async ({ page }) => {
  const ai = await setup(page)
  ai.mode = 'hold'
  await go(page).click()
  await expect.poll(() => ai.held.length).toBe(1)
  await page.getByTestId('ml-me-ziwei').click()
  await expect(box(page)).toHaveCount(0)
  await page.getByTestId('ml-me-bazi').click()
  await expect(page.getByTestId('ml-ai-loading')).toBeVisible()
  await expect(go(page)).toHaveCount(0)
  await ai.held[0]()
  await expect(reading(page)).toContainText('第 1 份')
  await page.reload()
  await expect(reading(page)).toContainText('第 1 份')
  expect(ai.sent).toHaveLength(1)
})

for (const [mode, seen, words] of [['refuse', 'ml-ai-refusal', '1925'], ['limit', 'ml-bz-ai-error', '今天的 AI 次數用完了'], ['fail', 'ml-bz-ai-error', 'AI 暫時無法解讀']] as const) {
  test.describe('等的時候切走', () => {
    test.use({ consoleAllow: [/status of (429|502)/] })
    test(`${mode}：在別的分頁時才回來，回到八字看得到；看過一次就不再出現，也沒有再叫 AI`, async ({ page }) => {
      const ai = await setup(page)
      ai.mode = 'hold'
      await topic(page, '工作')
      await page.getByTestId('ml-bz-step').nth(4).click()
      await go(page).click()
      await expect.poll(() => ai.held.length).toBe(1)
      await page.getByTestId('ml-me-ziwei').click()
      await expect(box(page)).toHaveCount(0)
      const back = page.waitForResponse((r) => r.url().includes(MOCK_URL) && r.request().method() === 'POST')
      await ai.held[0](mode)
      await back
      await page.waitForTimeout(200)
      await page.getByTestId('ml-me-bazi').click()
      await expect(page.getByTestId(seen)).toContainText(words)
      // 停在剛才問的主題與那一步大運
      await expect(page.getByTestId('ml-bz-topic-工作')).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByTestId('ml-bz-step').nth(4)).toHaveAttribute('aria-pressed', 'true')
      await page.getByTestId('ml-me-ziwei').click()
      await expect(box(page)).toHaveCount(0)
      await page.getByTestId('ml-me-bazi').click()
      await ready(page)
      await expect(page.getByTestId(seen)).toHaveCount(0)
      expect(ai.sent).toHaveLength(1)
    })
  })
}

for (const [mode, seen, words] of [['refuse', 'ml-ai-refusal', '1925'], ['limit', 'ml-bz-ai-error', '今天的 AI 次數用完了'], ['fail', 'ml-bz-ai-error', 'AI 暫時無法解讀'], ['ok', 'ml-ai-reading', '第 1 份'], ['ok 前先回來', 'ml-ai-reading', '第 1 份']] as const) {
  test.describe('等的時候到紫微改了近況', () => {
    test.use({ consoleAllow: [/status of (429|502)/] })
    test(`${mode}：回到八字看得到上次的結果，沒有再叫 AI；再用新的近況問`, async ({ page }) => {
      const ai = await setup(page)
      ai.mode = 'hold'
      await topic(page, '工作')
      await go(page).click()
      await expect.poll(() => ai.held.length).toBe(1)
      await page.getByTestId('ml-me-ziwei').click()
      await page.getByTestId('ml-context-open').click()
      await page.getByTestId('ml-context-input').fill('剛搬家')
      if (mode === 'ok 前先回來') {
        await page.getByTestId('ml-me-bazi').click()
        await expect(page.getByTestId('ml-ai-loading')).toBeVisible()
        await ai.held[0]('ok')
      } else {
        const back = page.waitForResponse((r) => r.url().includes(MOCK_URL) && r.request().method() === 'POST')
        await ai.held[0](mode)
        await back
        await page.waitForTimeout(200)
        await page.getByTestId('ml-me-bazi').click()
      }
      await expect(box(page).getByTestId(seen)).toContainText(words)
      await expect(page.getByTestId('ml-bz-topic-工作')).toHaveAttribute('aria-pressed', 'true')
      expect(ai.sent).toHaveLength(1)
      expect((await storedKeys(page)).filter((k) => k.includes('搬家'))).toEqual([])
      // 看過之後，換成在紫微打的近況再問：打的字還在
      ai.mode = 'ok'
      await expect(page.getByTestId('ml-bz-ai-newer')).toContainText('剛搬家')
      await checkLayout(page)
      await page.getByTestId('ml-bz-ai-use-newer').click()
      await expect(page.getByTestId('ml-context-input')).toHaveValue('剛搬家')
      await expect(page.getByTestId(seen)).toHaveCount(0)
      await go(page).click()
      await expect(reading(page)).toContainText('第 2 份')
      expect(ai.sent.map((b) => b.context ?? '')).toEqual(['', '剛搬家'])
    })
  })
}

test('回到上次的結果後自己改近況：提示收掉、打的字不會被舊的蓋掉、焦點不跳', async ({ page }) => {
  const ai = await setup(page)
  const field = page.getByTestId('ml-context-input'), newer = page.getByTestId('ml-bz-ai-newer')
  await page.getByTestId('ml-context-open').click()
  await field.fill('近況甲')
  ai.mode = 'hold'
  await go(page).click()
  await expect.poll(() => ai.held.length).toBe(1)
  await page.goto(`${BASE}#/tarot`)
  await page.getByTestId('ml-context-input').fill('近況乙')
  await ai.held[0]('ok')
  await page.goto(`${BASE}#/bazi`)
  await expect(reading(page)).toContainText('第 1 份')
  await expect(field).toHaveValue('近況甲')
  await expect(newer).toContainText('近況乙')
  await field.focus()
  await field.press('ControlOrMeta+a')
  // 記住這個輸入框：重新掛載的話就不是同一個了
  const same = await field.elementHandle()
  let typed = ''
  for (const ch of '近況丙丁') {
    await page.keyboard.insertText(ch)
    typed += ch
    await expect(field).toHaveValue(typed)
    await expect(field).toBeFocused()
    expect(await same!.evaluate((el) => el.isConnected)).toBe(true)
    await expect(newer).toHaveCount(0)
  }
  await page.getByTestId('ml-me-ziwei').click()
  await expect(page.getByTestId('ml-context-input')).toHaveValue('近況丙丁')
  await page.getByTestId('ml-me-bazi').click()
  await ready(page)
  await expect(field).toHaveValue('近況丙丁')
  await expect(newer).toHaveCount(0)
})

test('帶近況問過，重新整理後近況空白：看得到那份和提醒；重新解讀後只剩新的那一份，追問也換掉', async ({ page }) => {
  const ai = await setup(page)
  await page.getByTestId('ml-context-open').click()
  await page.getByTestId('ml-context-input').fill('剛搬家')
  await go(page).click()
  await expect(reading(page)).toContainText('第 1 份')
  await expect(page.getByTestId('ml-bz-ai-had-context')).toHaveCount(0)
  await page.reload()
  await expect(reading(page)).toContainText('第 1 份')
  const note = page.getByTestId('ml-bz-ai-had-context')
  await expect(note).toHaveText('上次有寫補充近況，這次沒有；要一樣的話先填回去。')
  // 填回去就是同一份，不用提醒
  await page.getByTestId('ml-context-open').click()
  await page.getByTestId('ml-context-input').fill('剛搬家')
  await expect(reading(page)).toContainText('第 1 份')
  await expect(note).toHaveCount(0)
  await page.getByTestId('ml-context-input').fill('')
  await expect(note).toBeVisible()
  const old = await aiKeys(page)
  await page.clock.setFixedTime(new Date('2026-06-02T12:00:00+08:00'))
  await again(page).click()
  await expect(reading(page)).toContainText('第 2 份')
  await expect(note).toHaveCount(0)
  const now = await aiKeys(page)
  expect(now).toHaveLength(1)
  expect(now).not.toEqual(old)
  // 畫面上也換掉了：填回舊的近況，不會冒出舊的那份
  await page.getByTestId('ml-context-input').fill('剛搬家')
  await expect(go(page)).toBeVisible()
  await page.reload()
  await expect(reading(page)).toContainText('第 2 份')
  expect(ai.sent).toHaveLength(2)
})

test('空白問過、寫近況又問過：清空欄位看到的是空白那份；重新解讀只換掉空白那份，有近況的還在', async ({ page }) => {
  const ai = await setup(page)
  await go(page).click()
  await expect(reading(page)).toContainText('第 1 份')
  await page.clock.setFixedTime(new Date('2026-06-02T12:00:00+08:00'))
  await page.getByTestId('ml-context-open').click()
  const input = page.getByTestId('ml-context-input')
  await input.fill('剛搬家')
  await go(page).click()
  await expect(reading(page)).toContainText('第 2 份')
  await input.fill('')
  await expect(reading(page)).toContainText('第 1 份')
  await expect(page.getByTestId('ml-bz-ai-had-context')).toHaveCount(0)
  await page.clock.setFixedTime(new Date('2026-06-03T12:00:00+08:00'))
  await again(page).click()
  await expect(reading(page)).toContainText('第 3 份')
  expect(await aiKeys(page)).toHaveLength(2)
  await page.reload()
  await expect(reading(page)).toContainText('第 3 份')
  await page.getByTestId('ml-context-open').click()
  await input.fill('剛搬家')
  await expect(reading(page)).toContainText('第 2 份')
  expect(ai.sent).toHaveLength(3)
})

test('帶近況問過、重新整理後重新解讀，中途刪除生日：一份都不留', async ({ page }) => {
  const ai = await setup(page)
  await page.getByTestId('ml-context-open').click()
  await page.getByTestId('ml-context-input').fill('剛搬家')
  await go(page).click()
  await expect(reading(page)).toContainText('第 1 份')
  await page.reload()
  await expect(page.getByTestId('ml-bz-ai-had-context')).toBeVisible()
  ai.mode = 'hold'
  await again(page).click()
  await expect.poll(() => ai.held.length).toBe(1)
  await page.getByTestId('ml-bz-clear').click()
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
  const back = page.waitForResponse((r) => r.url().includes(MOCK_URL) && r.request().method() === 'POST')
  await ai.held[0]()
  await back
  await page.waitForTimeout(200)
  expect(await aiKeys(page)).toEqual([])
})

test('等解讀時刪除生日、再填同一個生日：馬上可以按，只多叫 1 次，新的存得下來，舊的回答不會冒出來', async ({ page }) => {
  const ai = await setup(page)
  ai.mode = 'hold'
  await go(page).click()
  await expect.poll(() => ai.held.length).toBe(1)
  await page.getByTestId('ml-bz-clear').click()
  await fillBirth(page, { date: PERSON.date, clock: PERSON.clock, gender: '女' })
  await page.getByTestId('ml-make-chart').click()
  await ready(page)
  await expect(page.getByTestId('ml-ai-loading')).toHaveCount(0)
  await go(page).click()
  await expect.poll(() => ai.held.length).toBe(2)
  // 舊的先回來：不影響還在等的新請求
  await ai.held[0]()
  await page.waitForTimeout(200)
  await expect(page.getByTestId('ml-ai-loading')).toBeVisible()
  await page.getByTestId('ml-me-ziwei').click()
  await expect(box(page)).toHaveCount(0)
  await page.getByTestId('ml-me-bazi').click()
  await expect(page.getByTestId('ml-ai-loading')).toBeVisible()
  await ai.held[1]()
  await expect(reading(page)).toContainText('第 2 份')
  await page.reload()
  await expect(reading(page)).toContainText('第 2 份')
  expect(ai.sent).toHaveLength(2)
  expect(await aiKeys(page)).toHaveLength(1)
})

// 同一個瀏覽器開兩個分頁
async function second(page: Page, ai: Ai) {
  const tab = await page.context().newPage()
  await tab.emulateMedia({ reducedMotion: 'reduce' })
  await prepare(tab)
  await wire(tab, ai)
  await tab.goto(`${BASE}#/bazi`)
  await ready(tab)
  return tab
}

test('兩個分頁：一頁刪除生日，另一頁等著的解讀、追問、再按的解讀都不會把生日寫回去', async ({ page }) => {
  const ai = await setup(page)
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  const tab = await second(page, ai)
  await expect(reading(tab)).toContainText('第 1 份')
  // 另一頁：錢在等解讀
  ai.mode = 'hold'
  await topic(tab, '錢')
  await go(tab).click()
  await expect.poll(() => ai.held.length).toBe(1)
  await page.getByTestId('ml-bz-clear').click()
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
  expect(await aiKeys(page)).toEqual([])
  await ai.held[0]()
  await expect(reading(tab)).toContainText('第 2 份') // 額度用掉了，那一頁還是看得到
  ai.mode = 'ok'
  await follow(tab, '那我該怎麼做')
  await expect(tab.getByTestId('ml-followup-item')).toHaveCount(1)
  await topic(tab, '感情')
  await go(tab).click()
  await expect(reading(tab)).toBeVisible()
  // 進去改生日又取消，還是舊的那份生日：一樣不能寫
  await tab.getByTestId('ml-bz-redo').click()
  await tab.getByTestId('ml-birth-cancel').click()
  await go(tab).click()
  await expect(reading(tab)).toBeVisible()
  expect(await aiKeys(page)).toEqual([])
  expect((await storedKeys(page)).filter((k) => k.includes('1990'))).toEqual([])
})

test('刪除生日：記號、生日、八字解讀、紫微對話同一刻一起變，中間讀不到「新記號＋舊生日」', async ({ page }) => {
  const { hold, held } = await holdWrites(page, 'ml-bazi-wiped')
  await setup(page)
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  await putStored(page, { 'ml-birth': { solarDate: PERSON.date, timeIndex: 4, gender: '女' }, 'ml-natal': { date: PERSON.date, time: '08:30', cityId: 'taipei' }, 'ml-followup:1990-05-15|女|4': [] })
  const mine = (ks: string[]) => ks.filter((k) => /^ml-(person|birth|natal|bazi-|followup:)/.test(k)).map((k) => k.replace(/:.*/, ':')).sort()
  expect(mine(await storedKeys(page))).toEqual(['ml-bazi-ai:', 'ml-bazi-wiped', 'ml-birth', 'ml-followup:', 'ml-natal', 'ml-person'])
  await hold(true)
  await page.getByTestId('ml-bz-clear').click()
  await expect.poll(held).toBe(1)
  // 刪除還沒完成就先排隊讀：資料庫一放行，讀到的就是完成那一刻的樣子
  await page.evaluate(() => new Promise<void>((queued) => {
    const req = indexedDB.open('keyval-store')
    req.onsuccess = () => {
      const all = req.result.transaction('keyval').objectStore('keyval').getAllKeys()
      ;(window as unknown as { __snap: Promise<string[]> }).__snap = new Promise((done) => { all.onsuccess = () => done(all.result.map(String)) })
      queued()
    }
  }))
  await hold(false)
  expect(mine(await page.evaluate(() => (window as unknown as { __snap: Promise<string[]> }).__snap))).toEqual(['ml-bazi-wiped'])
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
})

// 這一頁的寫入、刪除可以設成失敗：full＝接下來幾次寫入丟「空間滿了」，stuck＝刪除也失敗
type Bad = { full: number; stuck: boolean }
const breakable = (page: Page) => page.addInitScript(() => {
  const bad = { full: 0, stuck: false }
  Object.assign(window, { __bad: bad })
  const { put, delete: del } = IDBObjectStore.prototype
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: Parameters<typeof put>) {
    if (bad.full > 0) { bad.full--; throw new DOMException('full', 'QuotaExceededError') }
    return put.apply(this, a)
  }
  IDBObjectStore.prototype.delete = function (this: IDBObjectStore, ...a: Parameters<typeof del>) {
    if (bad.stuck) throw new DOMException('no', 'UnknownError')
    return del.apply(this, a)
  }
})
const setBad = (page: Page, v: Partial<Bad>) => page.evaluate((x) => { Object.assign((window as unknown as { __bad: Bad }).__bad, x) }, v)
const birthKeys = async (page: Page) => (await storedKeys(page)).filter((k) => /^ml-(person|birth|natal|bazi-ai:|followup:)/.test(k))
const THREAD = { 'ml-followup:1990-05-15|女|4': [] }

for (const [times, full] of [['第一次', 1], ['每一次', 99]] as const) {
  test(`刪除生日時空間滿了（${times}寫入都失敗）：照樣全部刪掉，另一個分頁追問後還是 0 筆`, async ({ page, context }) => {
    await breakable(page)
    const ai = await setup(page)
    await go(page).click()
    await expect(reading(page)).toBeVisible()
    await putStored(page, THREAD)
    const other = await context.newPage()
    await prepare(other)
    await wire(other, ai)
    await other.goto(`${BASE}#/bazi`)
    await expect(reading(other)).toBeVisible()
    // 另一個分頁還有一份正在寫
    ai.mode = 'hold'
    if (full === 1) {
      await topic(other, '工作')
      await go(other).click()
      await expect.poll(() => ai.held.length).toBe(1)
    }
    await setBad(page, { full })
    await page.getByTestId('ml-bz-clear').click()
    await expect(page.getByTestId('ml-birth-form')).toBeVisible()
    expect(await birthKeys(page)).toEqual([])
    ai.mode = 'ok'
    if (full === 1) {
      await ai.held[0]()
      await expect(reading(other)).toBeVisible()
      await topic(other, '個性')
    }
    await follow(other, '那我該怎麼做')
    await expect(other.getByTestId('ml-followup-item')).toHaveCount(1)
    expect(await birthKeys(page)).toEqual([])
  })
}

test('刪除生日時資料庫連線壞了：換一條連線，照樣刪掉', async ({ page }) => {
  await page.addInitScript(() => {
    const broken = new WeakSet<IDBDatabase>()
    const real = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...a: Parameters<typeof real>) {
      const w = window as unknown as { __cut?: boolean }
      if (w.__cut) { w.__cut = false; broken.add(this) }
      if (broken.has(this)) throw new DOMException('closed', 'InvalidStateError')
      return real.apply(this, a)
    }
  })
  await setup(page)
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  await page.evaluate(() => { (window as unknown as { __cut: boolean }).__cut = true })
  await page.getByTestId('ml-bz-clear').click()
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
  expect(await birthKeys(page)).toEqual([])
})

for (const [where, button] of [['bazi', 'ml-bz-clear'], ['ziwei', 'ml-clear-birth'], ['astro', 'ml-clear-birth'], ['birth', 'ml-birth-clear']] as const) {
  test(`連刪除都失敗（#/${where}）：留在原處說沒刪成功，再按一次成功就清掉`, async ({ page }) => {
    await breakable(page)
    await setup(page)
    await go(page).click()
    await expect(reading(page)).toBeVisible()
    await putStored(page, THREAD)
    await page.goto(`${BASE}#/${where}`)
    const failed = page.getByTestId('ml-clear-failed')
    await expect(page.getByTestId(button)).toBeVisible()
    await expect(failed).toHaveCount(0)
    await setBad(page, { full: 99, stuck: true })
    await page.getByTestId(button).click()
    await expect(failed).toHaveText('這次沒刪成功，再按一次。')
    await expect(page.getByTestId(button)).toBeVisible()
    if (where !== 'birth') await expect(page.getByTestId('ml-birth-form')).toHaveCount(0)
    else await expect(page.getByTestId('ml-birth-y')).toHaveValue('1990')
    expect(await birthKeys(page)).toHaveLength(3)
    expect(await checkLayout(page)).toEqual([])
    await setBad(page, { full: 0, stuck: false })
    await page.getByTestId(button).click()
    await expect(page.getByTestId('ml-birth-form')).toBeVisible()
    await expect(page.getByTestId('ml-birth-y')).toHaveValue('')
    await expect(failed).toHaveCount(0)
    expect(await birthKeys(page)).toEqual([])
  })
}

test('兩個分頁：一頁重新解讀後，另一頁拿舊的追問，不會蓋掉新的解讀', async ({ page }) => {
  const ai = await setup(page)
  await go(page).click()
  await expect(reading(page)).toContainText('第 1 份')
  const tab = await second(page, ai)
  await expect(reading(tab)).toContainText('第 1 份')
  await page.clock.setFixedTime(new Date('2026-06-02T12:00:00+08:00'))
  await again(page).click()
  await expect(reading(page)).toContainText('第 2 份')
  await follow(tab, '那我該怎麼做')
  await expect(tab.getByTestId('ml-followup-item')).toHaveCount(1)
  await page.reload()
  await expect(reading(page)).toContainText('第 2 份')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
  await tab.getByTestId('ml-followup-clear').click()
  await expect(tab.getByTestId('ml-followup-item')).toHaveCount(0)
  await page.reload()
  await expect(reading(page)).toContainText('第 2 份')
})

test('兩個分頁各問一題：重新整理後兩則都在；在一邊清除後，兩則都沒了', async ({ page }) => {
  const ai = await setup(page)
  await go(page).click()
  await expect(reading(page)).toContainText('第 1 份')
  const tab = await second(page, ai)
  await expect(reading(tab)).toContainText('第 1 份')
  await follow(page, '甲分頁的問題')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await follow(tab, '乙分頁的問題')
  await expect(tab.getByTestId('ml-followup-item').filter({ hasText: '乙分頁的問題' })).toHaveCount(1)
  for (const p of [page, tab]) {
    await p.reload()
    await expect(p.getByTestId('ml-followup-item')).toHaveCount(2)
    await expect(p.getByTestId('ml-followup-item').nth(0)).toContainText('甲分頁的問題')
    await expect(p.getByTestId('ml-followup-item').nth(1)).toContainText('乙分頁的問題')
  }
  await tab.getByTestId('ml-followup-clear').click()
  await expect(tab.getByTestId('ml-followup-item')).toHaveCount(0)
  await page.reload()
  await expect(reading(page)).toContainText('第 1 份')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
})

test('第一則回答沒存進去、第二則存成功：兩則都在，換主題再回來也在；第三次提問的前後文兩則都有', async ({ page }) => {
  const fail = await failWrites(page, 'ml-bazi-ai:')
  const ai = await setup(page)
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  const items = page.getByTestId('ml-followup-item')
  await fail(1)
  await follow(page, '第一題')
  await expect(items).toHaveCount(1)
  await topic(page, '錢'); await topic(page, '個性')
  await follow(page, '第二題')
  await expect(items).toHaveCount(2)
  await expect(items.nth(0)).toContainText('第一題')
  await expect(items.nth(1)).toContainText('第二題')
  await follow(page, '第三題')
  await expect(items).toHaveCount(3)
  expect((ai.sent.at(-1) as unknown as { history: { q: string }[] }).history.map((h) => h.q).slice(1)).toEqual(['第一題', '第二題'])
  await page.reload()
  await expect(items).toHaveCount(3)
})

test('「清除對話」沒清成功：對話留著並說明，再按一次成功就清掉，重新整理也沒有', async ({ page }) => {
  const fail = await failWrites(page, 'ml-bazi-ai:')
  await setup(page)
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  await follow(page, '第一題')
  const items = page.getByTestId('ml-followup-item'), failed = page.getByTestId('ml-followup-clear-failed')
  await expect(items).toHaveCount(1)
  await fail(99)
  await page.getByTestId('ml-followup-clear').click()
  await expect(failed).toHaveText('這次沒清成功，再按一次。')
  await expect(items).toHaveCount(1)
  expect(await checkLayout(page)).toEqual([])
  expect(await checkContrast(page, '.ml-bz-ai')).toEqual([])
  await fail(0)
  await page.getByTestId('ml-followup-clear').click()
  await expect(items).toHaveCount(0)
  await expect(failed).toHaveCount(0)
  await page.reload()
  await expect(reading(page)).toBeVisible()
  await expect(items).toHaveCount(0)
})

test('全新裝置、記號永遠寫不進去：一頁刪除生日，另一頁再解讀，裝置裡沒有任何帶生日的 key', async ({ page, context }) => {
  await neverMarks(page)
  const ai = await setup(page, null)
  await fillBirth(page, { date: PERSON.date, clock: PERSON.clock, gender: '女' })
  await page.getByTestId('ml-make-chart').click()
  await expect(go(page)).toBeVisible()
  const other = await context.newPage()
  await prepare(other)
  await wire(other, ai)
  await other.goto(`${BASE}#/bazi`)
  await expect(go(other)).toBeVisible()
  expect(await birthKeys(page)).toEqual(['ml-person'])
  await page.getByTestId('ml-bz-clear').click()
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
  await go(other).click()
  await expect(reading(other)).toBeVisible()
  await follow(other, '再問一題')
  await expect(other.getByTestId('ml-followup-item')).toHaveCount(1)
  expect(await birthKeys(page)).toEqual([])
})

for (const alone of [false, true]) {
  test(`刪除失敗的那一頁再解讀、追問：${alone ? '沒有人刪掉，照常存' : '別的分頁刪成功了，寫不回來'}`, async ({ page, context }) => {
    await breakable(page)
    const ai = await setup(page)
    await expect(go(page)).toBeVisible()
    const other = await context.newPage()
    await prepare(other)
    await wire(other, ai)
    await other.goto(`${BASE}#/bazi`)
    await expect(go(other)).toBeVisible()
    await setBad(page, { full: 99, stuck: true })
    await page.getByTestId('ml-bz-clear').click()
    await expect(page.getByTestId('ml-clear-failed')).toBeVisible()
    await setBad(page, { full: 0, stuck: false })
    if (!alone) {
      await other.getByTestId('ml-bz-clear').click()
      await expect(other.getByTestId('ml-birth-form')).toBeVisible()
    }
    await go(page).click()
    await expect(reading(page)).toBeVisible()
    await follow(page, '再問一題')
    await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
    expect((await birthKeys(page)).map((k) => k.split(':')[0])).toEqual(alone ? ['ml-bazi-ai', 'ml-person'] : [])
    if (!alone) return
    await page.reload()
    await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  })
}

test('存不進裝置：問了就切走，回來看得到解讀，AI 只叫 1 次；看過之後不會一直跳回那個主題', async ({ page }) => {
  // 寫解讀的 transaction 一律失敗
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (v: unknown, k?: IDBValidKey) {
      const r = put.call(this, v, k)
      if (String(k).startsWith('ml-bazi-ai:')) this.transaction.abort()
      return r
    }
  })
  const ai = await setup(page)
  ai.mode = 'hold'
  await topic(page, '工作')
  await go(page).click()
  await expect.poll(() => ai.held.length).toBe(1)
  await page.getByTestId('ml-me-ziwei').click()
  await expect(box(page)).toHaveCount(0)
  const back = page.waitForResponse((r) => r.url().includes(MOCK_URL) && r.request().method() === 'POST')
  await ai.held[0]()
  await back
  await page.waitForTimeout(300)
  await page.getByTestId('ml-me-bazi').click()
  await expect(page.getByTestId('ml-bz-topic-工作')).toHaveAttribute('aria-pressed', 'true')
  await expect(reading(page)).toContainText('第 1 份')
  expect(await aiKeys(page)).toEqual([])
  await page.getByTestId('ml-me-ziwei').click()
  await expect(box(page)).toHaveCount(0)
  await page.getByTestId('ml-me-bazi').click()
  await ready(page)
  await expect(page.getByTestId('ml-bz-topic-個性')).toHaveAttribute('aria-pressed', 'true')
  expect(ai.sent).toHaveLength(1)
})

test('按清除後存檔還沒完成就送新問題：等待提示不消失，最後只有新的那一則，重新整理也一樣', async ({ page }) => {
  const { hold, held } = await holdWrites(page, 'ml-bazi-ai:')
  const ai = await setup(page)
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  await follow(page, '舊的問題')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  ai.mode = 'hold'
  await hold(true)
  await page.getByTestId('ml-followup-clear').click()
  await expect.poll(held).toBe(1)
  await follow(page, '新的問題')
  await expect.poll(() => ai.held.length).toBe(1)
  // 送給 AI 的對話不帶清掉的那一則
  expect(JSON.stringify((ai.sent.at(-1) as unknown as { history: unknown }).history)).not.toContain('舊的問題')
  await hold(false)
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
  await page.waitForTimeout(200)
  await expect(page.getByTestId('ml-ai-loading')).toBeVisible()
  await ai.held[0]()
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-item')).toContainText('新的問題')
  await page.reload()
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await expect(page.getByTestId('ml-followup-item')).toContainText('新的問題')
})

test('追問存檔的途中按清除：那一則不會又冒出來', async ({ page }) => {
  const { hold, held } = await holdWrites(page, 'ml-bazi-ai:')
  await setup(page)
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  await follow(page, '第一題')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await hold(true)
  await follow(page, '第二題')
  await expect.poll(held).toBe(1)
  // 盯著畫面：閃一下也不行
  await page.evaluate(() => {
    const w = window as unknown as { __most: number }
    w.__most = 0
    new MutationObserver(() => { w.__most = Math.max(w.__most, document.querySelectorAll('[data-testid="ml-followup-item"]').length) }).observe(document.body, { childList: true, subtree: true })
  })
  await page.getByTestId('ml-followup-clear').click()
  await hold(false)
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
  await page.waitForTimeout(200)
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { __most: number }).__most)).toBeLessThan(2)
  await page.reload()
  await expect(reading(page)).toBeVisible()
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
})

test('等追問時切走再切回：可以再問，不會停在解讀中', async ({ page }) => {
  const ai = await setup(page)
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  ai.mode = 'hold'
  await follow(page, '那我該怎麼做')
  await expect.poll(() => ai.held.length).toBe(1)
  await topic(page, '錢')
  await topic(page, '個性')
  await expect(page.getByTestId('ml-ai-loading')).toHaveCount(0)
  ai.mode = 'ok'
  await follow(page, '再問一次')
  await expect(page.getByTestId('ml-followup-item')).toContainText('先把手上的事做完')
})

test('「清除對話」後馬上重新整理：追問不會跑回來，解讀還在', async ({ page }) => {
  await watchWrites(page)
  await setup(page)
  await go(page).click()
  await follow(page, '那我該怎麼做')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  expect(await pendingWhenGone(page, 'ml-followup-item', () => page.getByTestId('ml-followup-clear').click())).toBe(0)
  await page.reload()
  await expect(reading(page)).toContainText('第 1 份')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
})

test('IndexedDB 不能用（無痕模式）：照樣能解讀、追問、切主題，不報錯；清除對話、刪除生日直接清掉，不說沒成功', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { value: { open: () => { throw new DOMException('denied', 'SecurityError') } } }) })
  const ai = await setup(page, null)
  await fillBirth(page, { date: PERSON.date, clock: PERSON.clock, gender: '女' })
  await page.getByTestId('ml-make-chart').click()
  await go(page).click()
  await expect(reading(page)).toContainText('第 1 份')
  await follow(page, '那我該怎麼做')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await topic(page, '錢'); await topic(page, '個性')
  await expect(reading(page)).toContainText('第 1 份')
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  await page.getByTestId('ml-followup-clear').click()
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(0)
  await expect(page.getByTestId('ml-followup-clear-failed')).toHaveCount(0)
  await page.getByTestId('ml-bz-clear').click()
  await expect(page.getByTestId('ml-birth-form')).toBeVisible()
  await expect(page.getByTestId('ml-birth-y')).toHaveValue('')
  await expect(page.getByTestId('ml-clear-failed')).toHaveCount(0)
  expect(ai.sent).toHaveLength(2)
})

test('點別步大運：送出去的今年運勢不變，只有大運換成選的那步', async ({ page }) => {
  const ai = await setup(page, OTHER)
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  for (let i = 0; i < 9; i++) {
    await page.getByTestId('ml-bz-step').nth(i).click()
    if (await go(page).count()) { await go(page).click(); await expect(reading(page)).toBeVisible() }
  }
  expect(ai.sent).toHaveLength(9)
  expect(new Set(ai.sent.map((b) => JSON.stringify({ ...b.facts.year, marks: 0 }))).size).toBe(1)
  // marks 是跟現在那步比的：只有選現在那步（第一次）才送
  expect(ai.sent.map((b) => 'marks' in b.facts.year)).toEqual([true, ...Array(8).fill(false)])
  expect(new Set(ai.sent.map((b) => b.facts.luck?.ganzhi)).size).toBe(9)
})

test('大運九步都走完的人：停在最後一步並說明，沒有「現在這一步」；還沒起運的停在第一步', async ({ page }) => {
  const ai = await setup(page, { ...PERSON, date: '1901-03-10' })
  const steps = page.getByTestId('ml-bz-step')
  await expect(page.getByTestId('ml-bz-no-step')).toContainText('都已經走完了')
  await expect(steps.nth(8)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-testid=ml-bz-step][data-now]')).toHaveCount(0)
  await expect(page.getByTestId('ml-bz-say-step')).not.toContainText('這十年')
  await go(page).click()
  await expect(reading(page)).toBeVisible()
  expect(ai.sent[0].facts.luck).toBeUndefined()
  // 點別步就送那步
  await steps.nth(1).click()
  await go(page).click()
  await expect.poll(() => ai.sent.length).toBe(2)
  const gz = async (i: number) => (await steps.nth(i).getAttribute('aria-label'))!.match(/，(..)大運/)![1]
  expect(ai.sent[1].facts.luck?.ganzhi).toBe(await gz(1))
  await expect(reading(page)).toBeVisible()
  await putStored(page, { 'ml-person': { current: { ...PERSON, date: '2026-04-20' }, others: [] } })
  await page.reload()
  await expect(page.getByTestId('ml-bz-no-step')).toContainText('還沒開始走大運')
  await go(page).click()
  await expect.poll(() => ai.sent.length).toBe(3)
  expect(ai.sent[2].facts.luck).toBeUndefined()
  await expect(reading(page)).toBeVisible()
  await expect(steps.nth(0)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-testid=ml-bz-step][data-now]')).toHaveCount(0)
  await putStored(page, { 'ml-person': { current: PERSON, others: [] } })
  await page.reload()
  await expect(page.locator('[data-testid=ml-bz-step][data-now]')).toHaveCount(1)
  await expect(page.getByTestId('ml-bz-no-step')).toHaveCount(0)
})

for (const [who, date, home] of [['還沒起運', '2026-04-20', 0], ['九步都走完', '1901-03-10', 8], ['正常走運中', PERSON.date, -1]] as const) {
  test(`${who}的人：問一次 → 點第二步 → 點回原本那步，看得到同一份，AI 只叫 1 次`, async ({ page }) => {
    const ai = await setup(page, { ...PERSON, date })
    const steps = page.getByTestId('ml-bz-step')
    await go(page).click()
    await expect(reading(page)).toContainText('第 1 份')
    await follow(page, '那我該怎麼做')
    await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
    const back = home < 0 ? page.locator('[data-testid=ml-bz-step][data-now]') : steps.nth(home)
    await expect(back).toHaveAttribute('aria-pressed', 'true')
    await steps.nth(1).click()
    await expect(reading(page)).toHaveCount(0)
    await expect(go(page)).toBeVisible()
    await back.click()
    await expect(reading(page)).toContainText('第 1 份')
    await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
    expect(ai.sent.filter((b) => b.mode !== 'followup')).toHaveLength(1)
  })
}

test('隱私說法如實：AI 區塊與隱私權頁都說會送出命盤的判斷資料，也說存在自己的裝置', async ({ page }) => {
  await setup(page)
  await expect(page.getByTestId('ml-bz-ai-note')).toContainText('不送生日和時間，但會送出命盤的判斷資料')
  await page.goto(`${BASE}#/privacy`)
  const p = page.getByTestId('ml-privacy')
  await expect(p).toContainText('八字不送生日和時間，但會送出命盤的判斷資料')
  await expect(p).toContainText('八字的 AI 解讀和你接著問的對話，存在你自己的裝置')
  await expect(p).toContainText('按「刪除生日」會一起清掉')
})

// ───────── 填生日：全部填好才出現八字表 ─────────
const preview = (page: Page) => page.getByTestId('ml-birth-preview')
for (const [where, shown] of [['birth', true], ['bazi', true], ['ziwei', false], ['astro', false]] as const) {
  test(`填生日（#/${where}）：沒填、只有日期、缺性別都沒有八字表${shown ? '，填好才出現' : '，填好也沒有'}`, async ({ page }) => {
    await setup(page, null)
    await page.goto(`${BASE}#/${where}`)
    await expect(page.getByTestId('ml-birth-form')).toBeVisible()
    const none = async () => {
      await expect(preview(page)).toHaveCount(0)
      await expect(page.getByTestId('ml-birth-form')).not.toContainText('八字就會排在這裡')
    }
    await none()
    await fillBirth(page, { date: PERSON.date }); await none()
    await fillBirth(page, { clock: '08:3' }); await none()
    await fillBirth(page, { clock: '08:30' }); await none()
    await expect(page.getByTestId('ml-make-chart')).toBeDisabled()
    // 手機：選性別的當下，剛按的按鈕和上面的欄位、下面的送出鈕都不移動
    const tops = () => page.evaluate(() => ['ml-birth-y', 'ml-birth-clock', 'ml-gender-女', 'ml-birth-city', 'ml-make-chart'].map((id) => Math.round(document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top + scrollY)))
    const before = await tops()
    await fillBirth(page, { gender: '女' })
    await expect(page.getByTestId('ml-make-chart')).toBeEnabled()
    if (shown) await expect(page.getByTestId('ml-birth-pillar')).toHaveCount(4)
    else await none()
    expect(await tops()).toEqual(before)
    await fillBirth(page, { unknown: true })
    if (shown) await expect(preview(page)).toContainText('不知道時辰，先排三柱')
    else await none()
    await page.getByTestId('ml-birth-mode-hour').click(); await none()
  })
}

for (const size of SIZES) {
  test(`版面：${size.name} ${size.width} 寬，填好生日與保留的解讀不破版、對比夠`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await setup(page, null)
    await fillBirth(page, { date: PERSON.date, clock: PERSON.clock, gender: '女' })
    await expect(preview(page)).toBeVisible()
    expect(await checkLayout(page)).toEqual([])
    expect(await checkContrast(page, '.ml-bi')).toEqual([])
    await page.getByTestId('ml-make-chart').click()
    await go(page).click()
    await expect(again(page)).toBeVisible()
    expect(await checkLayout(page)).toEqual([])
    expect(await checkContrast(page, '.ml-bz-ai')).toEqual([])
  })
}

const strengthNote = (page: Page) => page.getByTestId('ml-bz-ai-strength')
for (const size of SIZES) {
  test(`強弱講反的解讀、回答：上方有一行提醒，重新整理還在；正常的沒有（${size.width} 寬不破版）`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    // 這張盤身弱、把握高
    const ai = await setup(page, OTHER)
    await go(page).click()
    await expect(reading(page)).toBeVisible()
    await follow(page, '那我該怎麼做')
    await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
    await expect(strengthNote(page)).toHaveCount(0)
    // 正常的解讀，講反的回答：只有那則回答上方有
    ai.say = '你的日主偏強。'
    await follow(page, '再說細一點')
    await expect(page.getByTestId('ml-followup-item')).toHaveCount(2)
    await expect(strengthNote(page)).toHaveCount(1)
    await expect(page.getByTestId('ml-followup-item').nth(1).getByTestId('ml-bz-ai-strength')).toBeVisible()
    // 講反的解讀，正常的回答
    await topic(page, '工作')
    await go(page).click()
    await expect(reading(page)).toContainText('你的日主偏強')
    ai.say = '你的日主偏弱。'
    await follow(page, '那我該怎麼做')
    await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
    const seen = async () => {
      await expect(strengthNote(page)).toHaveCount(1)
      await expect(strengthNote(page)).toHaveText('AI 這次對強弱的說法跟排盤不太一樣，以上面的排盤為準。')
      const [note, body] = [await strengthNote(page).boundingBox(), await reading(page).boundingBox()]
      expect(note!.y + note!.height).toBeLessThanOrEqual(body!.y)
    }
    await seen()
    await page.reload()
    await ready(page)
    await expect(reading(page)).toBeVisible()
    await expect(page.getByTestId('ml-followup-item').nth(1).getByTestId('ml-bz-ai-strength')).toBeVisible()
    await topic(page, '工作')
    await seen()
    expect(await checkLayout(page)).toEqual([])
    expect(await checkContrast(page, '.ml-bz-ai')).toEqual([])
    expect(ai.sent).toHaveLength(5)
  })
}
