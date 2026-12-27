import type { Page, Route } from 'playwright/test'
import { BASE, SIZES, checkContrast, checkLayout, expect, fillBirth, prepare, test } from './checks'

// 八字的判斷、白話與 AI 解讀（虛構生辰；AI 一律用 page.route 假的回應）
const MOCK_URL = '/__mock-ai'
const url = (d = '1990-05-15', t = '08:30') => `${BASE}#/bazi?d=${d}&t=${t}&g=女`
const CHART = { low: url(), high: url('1941-01-01', '00:30'), noHour: url('1990-05-15', 'unknown'), follow: url('1967-06-08', '14:30'), falseFollow: url('1942-12-04', '06:30') }
const card = [{ id: 'B題-工作', title: '看工作先看什麼', source: '本站整理' }]
const reading = (tone: string, text = '月支坐七殺，壓力是動力。', basis = '月支主氣是七殺') => ({
  verdict: '先挑一件事做完', tone, paragraphs: [{ title: '工作', text, basis: [basis], cards: card }], prediction: { claim: '一個月內可以回頭看看', dueDate: '2099-01-01' },
})
type Body = { kind: string; question: string; tone: string; mode?: string; context?: string; facts: Record<string, unknown> & { topic: string; luck: { ganzhi: string } }; history?: { q: string; a: string }[] }
type Reply = (b: Body) => { status?: number; body: unknown }

async function setup(page: Page, reply: Reply, hash = CHART.low) {
  const sent: Body[] = []
  await page.clock.setFixedTime(new Date('2026-06-01T12:00:00+08:00'))
  await page.addInitScript((u) => { (window as unknown as { __MINGLI_AI_URL__: string }).__MINGLI_AI_URL__ = u }, MOCK_URL)
  await page.route(`**${MOCK_URL}`, async (route: Route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ai":true,"maintenance":false}' })
    const b = route.request().postDataJSON() as Body
    sent.push(b)
    const r = reply(b)
    await route.fulfill({ status: r.status ?? 200, contentType: 'application/json', body: JSON.stringify(r.body) })
  })
  await page.goto(hash)
  await expect(page.getByTestId('ml-bz-judge')).toBeVisible()
  return sent
}
const go = (page: Page) => page.getByTestId('ml-bz-ai-go').click()

test.use({ viewport: { width: 390, height: 844 } })
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepare(page)
})

test('一打開就有結論、五列判斷、這十年與今年、工作、感情，沒有叫 AI', async ({ page }) => {
  const sent = await setup(page, () => ({ body: {} }))
  await expect(page.getByTestId('ml-bz-head')).toHaveText('你撐得住事，也太習慣自己撐。')
  for (const [id, text] of [['day', '庚金'], ['strength', '接近中和，兩種看法都有'], ['pattern', '七殺格'], ['like', '喜水、木'], ['elements', '金5']]) {
    await expect(page.getByTestId(`ml-bz-judge-${id}`)).toContainText(text)
    await expect(page.getByTestId(`ml-bz-judge-${id}`)).toContainText('依據')
  }
  await expect(page.getByTestId('ml-bz-judge-like').locator('th')).toHaveText('喜忌參考')
  await expect(page.getByTestId('ml-bz-judge-pattern').locator('th')).toHaveText('格局參考')
  await expect(page.getByTestId('ml-bz-school')).toHaveText('強弱以《滴天髓闡微》的看法為主，各家判法不同。')
  await expect(page.getByTestId('ml-bz-say-step')).toContainText('這十年')
  await expect(page.getByTestId('ml-bz-say-step')).toContainText('丁是正官')
  await expect(page.getByTestId('ml-bz-say-year')).toContainText('今年丙午')
  await page.getByTestId('ml-bz-step').nth(4).click()
  await expect(page.getByTestId('ml-bz-say-step')).toContainText('丙子那十年')
  await expect(page.getByTestId('ml-bz-say-year')).toContainText('今年丙午')
  for (const id of ['work', 'love']) for (const w of ['可以這樣做', '依據']) await expect(page.getByTestId(`ml-bz-${id}`)).toContainText(w)
  // 詞的白話收在表格下面，點了打開
  await page.getByTestId('ml-bz-terms-open').click()
  await expect(page.getByTestId('ml-bz-terms')).toContainText('日柱的天干，代表你自己')
  expect(sent).toEqual([])
})

test('把握高直接講；少了時辰、假從、真從各有自己的說法', async ({ page }) => {
  await setup(page, () => ({ body: {} }), CHART.high)
  const strength = page.getByTestId('ml-bz-judge-strength')
  await expect(strength.locator('.ml-bz-val')).toHaveText('弱')
  await expect(strength).not.toContainText('兩種看法')
  for (const [u, v, two] of [[CHART.noHour, '少了時辰，還不能確定', true], [CHART.falseFollow, '這張盤有兩種看法', true], [CHART.follow, '從弱', false]] as const) {
    await page.goto(u); await page.reload()
    await expect(strength.locator('.ml-bz-val')).toHaveText(v)
    if (two) await expect(strength).toContainText('兩種看法')
    await expect(page.getByTestId('ml-bz-judge-like')).toContainText('參考')
  }
})

test('選主題、補充近況，按了才叫 AI；換主題回到按鈕；追問帶上解讀', async ({ page }) => {
  const sent = await setup(page, (b) => ({ body: b.mode === 'followup' ? { followup: { action: 'answer', text: '先把手上的事做完', basis: ['月支七殺'], cards: card } } : reading(b.tone) }))
  await page.getByTestId('ml-bz-topic-工作').click()
  await page.getByTestId('ml-context-open').click()
  await page.getByTestId('ml-context-input').fill('剛換工作')
  expect(sent).toHaveLength(0)
  await go(page)
  await expect(page.getByTestId('ml-ai-reading')).toContainText('先挑一件事做完')
  expect(sent[0]).toMatchObject({ kind: 'bazi', context: '剛換工作', facts: { topic: '工作', luck: { ganzhi: '丁丑' }, year: { ganzhi: '丙午' } } })
  await page.getByTestId('ml-followup-input').fill('那我該怎麼做')
  await page.getByTestId('ml-followup-send').click()
  await expect(page.getByTestId('ml-followup-item')).toContainText('先把手上的事做完')
  expect(sent[1]).toMatchObject({ kind: 'bazi', mode: 'followup', question: '那我該怎麼做', facts: { topic: '工作' } })
  expect(sent[1].history).toHaveLength(1)
  expect(await checkLayout(page)).toEqual([])
  expect(await checkContrast(page, '.ml-bz-ai')).toEqual([])
  await page.getByTestId('ml-bz-topic-錢').click()
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(0)
  await expect(page.getByTestId('ml-bz-ai-go')).toHaveText('AI 解讀我的錢')
  expect(sent).toHaveLength(2)
})

test('看別步大運再問 AI：送的是選中的那一步', async ({ page }) => {
  const sent = await setup(page, (b) => ({ body: reading(b.tone) }))
  await page.getByTestId('ml-bz-step').nth(4).click()
  await go(page)
  await expect(page.getByTestId('ml-ai-reading')).toBeVisible()
  expect(sent[0].facts.luck.ganzhi).toBe('丙子')
})

test('AI 寫錯十神：不採用；只有強弱寫得太肯定：照樣顯示，不白花一次', async ({ page }) => {
  await setup(page, (b) => ({ body: reading(b.tone, '月支坐正官，守規矩。') }))
  await go(page)
  await expect(page.getByTestId('ml-bz-ai-error')).toBeVisible()
  await expect(page.getByTestId('ml-ai-reading')).toHaveCount(0)
  await page.reload()
  await setup(page, (b) => ({ body: reading(b.tone, '你身強，撐得住。') }))
  await go(page)
  await expect(page.getByTestId('ml-ai-reading')).toContainText('你身強，撐得住。')
  await expect(page.getByTestId('ml-bz-ai-error')).toHaveCount(0)
})

// 時間用假時鐘快轉，後端的回應由測試決定什麼時候放行
async function slowSetup(page: Page) {
  await page.clock.install({ time: new Date('2026-06-01T12:00:00+08:00') })
  await setup(page, () => ({ body: {} }), CHART.high)
  const waiting: Route[] = []
  await page.route(`**${MOCK_URL}`, (route) => (route.request().method() === 'GET' ? route.fallback() : void waiting.push(route)))
  await page.getByTestId('ml-bz-topic-工作').click()
  await go(page)
  await expect.poll(() => waiting.length).toBe(1)
  const release = (route: Route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reading((route.request().postDataJSON() as Body).tone, '月支坐偏財，機會多。', '月支主氣是偏財')) })
  return { waiting, release }
}

test('後端 50 秒才回：超過 20 秒多一句「還在寫」，回來後照樣顯示解讀', async ({ page }) => {
  const { waiting, release } = await slowSetup(page)
  await page.clock.fastForward(15_000)
  await expect(page.getByTestId('ml-ai-loading')).toBeVisible()
  await expect(page.getByTestId('ml-ai-slow')).toHaveCount(0)
  await page.clock.fastForward(6_000)
  await expect(page.getByTestId('ml-ai-slow')).toContainText('還在寫')
  expect(await checkLayout(page)).toEqual([])
  expect(await checkContrast(page, '.ml-bz-ai')).toEqual([])
  await page.clock.fastForward(29_000)
  await expect(page.getByTestId('ml-ai-loading')).toBeVisible()
  await release(waiting[0])
  await expect(page.getByTestId('ml-ai-reading')).toContainText('月支坐偏財')
  await expect(page.getByTestId('ml-bz-ai-error')).toHaveCount(0)
  await expect(page.getByTestId('ml-ai-loading')).toHaveCount(0)
})

test('後端一直不回：到上限停下來顯示失敗，再按一次可以重試', async ({ page }) => {
  const { waiting, release } = await slowSetup(page)
  await page.clock.fastForward(65_000)
  await expect(page.getByTestId('ml-ai-loading')).toBeVisible()
  await page.clock.fastForward(6_000)
  await expect(page.getByTestId('ml-bz-ai-error')).toContainText('AI 暫時無法解讀')
  await expect(page.getByTestId('ml-ai-loading')).toHaveCount(0)
  await go(page)
  await expect.poll(() => waiting.length).toBe(2)
  await expect(page.getByTestId('ml-ai-slow')).toHaveCount(0)
  await release(waiting[1])
  await expect(page.getByTestId('ml-ai-reading')).toBeVisible()
  await expect(page.getByTestId('ml-bz-ai-error')).toHaveCount(0)
})

test('婉拒：顯示後端的話，不出現失敗字樣', async ({ page }) => {
  await setup(page, () => ({ body: { refusal: { kind: 'selfharm', message: '先照顧自己，安心專線 1925 隨時有人在。' } } }))
  await go(page)
  await expect(page.getByTestId('ml-ai-refusal')).toContainText('1925')
  await expect(page.getByTestId('ml-bz-ai-error')).toHaveCount(0)
})

test('請求裡沒有生日、時辰、性別、四柱干支（解讀與追問、所有請求）', async ({ page }) => {
  const seen: string[] = []
  page.on('request', (r) => seen.push(decodeURIComponent(`${r.url()}\n${JSON.stringify(r.headers())}\n${r.postData() ?? ''}`)))
  const sent = await setup(page, (b) => ({ body: b.mode === 'followup' ? { followup: { action: 'refuse', text: '這個先不看' } } : reading(b.tone) }), url('1990-05-15', '08:37'))
  await go(page)
  await page.getByTestId('ml-followup-input').fill('再說細一點')
  await page.getByTestId('ml-followup-send').click()
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  expect(sent).toHaveLength(2)
  expect(seen.filter((s) => s.includes(MOCK_URL)).length).toBeGreaterThanOrEqual(2)
  const forms = ['1990', '05-15', '5月15日', '5 月 15 日', '08:37', '辰時', '四月廿一']
  expect(seen.filter((s) => forms.some((f) => s.includes(f)))).toEqual([])
  for (const b of sent) expect(JSON.stringify(b)).not.toMatch(/庚午|辛巳|庚辰|"女"|gender/)
})

test.describe('後端回錯誤', () => {
  test.use({ consoleAllow: [/status of 4(00|29)/] })
  test('線上後端還不認得八字（400）：頁面照常，只是沒有 AI 解讀，可以再試', async ({ page }) => {
    const sent = await setup(page, () => ({ status: 400, body: { error: 'Invalid kind' } }))
    await go(page)
    await expect(page.getByTestId('ml-bz-ai-error')).toContainText('AI 暫時無法解讀')
    await expect(page.getByTestId('ml-ai-help')).toContainText('1925')
    await expect(page.getByTestId('ml-bz-head')).toBeVisible()
    await go(page)
    await expect.poll(() => sent.length).toBe(2)
  })
  test('次數用完（429）：說今天用完了', async ({ page }) => {
    await setup(page, () => ({ status: 429, body: { error: 'limit' } }))
    await go(page)
    await expect(page.getByTestId('ml-bz-ai-error')).toContainText('用完')
    await expect(page.getByTestId('ml-ai-help')).toContainText('1925')
  })
})

test('沒有設定 AI 網址：整段 AI 不出現，其他照常', async ({ page }) => {
  await page.goto(CHART.low)
  await expect(page.getByTestId('ml-bz-judge')).toBeVisible()
  await expect(page.getByTestId('ml-bz-ai')).toHaveCount(0)
})

test('手機捲動：沒有內容永遠被底部選單蓋住（命盤每一列、各段、AI 解讀與追問、頁尾）', async ({ page }) => {
  await setup(page, (b) => ({ body: b.mode === 'followup' ? { followup: { action: 'answer', text: '先把手上的事做完', basis: ['月支七殺'], cards: card } } : reading(b.tone) }))
  await go(page)
  await page.getByTestId('ml-followup-input').fill('那我該怎麼做')
  await page.getByTestId('ml-followup-send').click()
  await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
  // 實際捲過去，畫面上那一點摸得到的是內容本身，不是選單
  const blocks = page.locator('.ml-bz-table tr, .ml-bz-judge tr, .ml-bz-step[data-now], .ml-bz-say p, .ml-bz-scene-t, .ml-ai-para, [data-testid=ml-followup-item], [data-testid=ml-followup-input], [data-testid=ml-bz-clear], .ml-main a')
  const n = await blocks.count()
  expect(n).toBeGreaterThan(25)
  for (let i = 0; i < n; i++) {
    const seen = await blocks.nth(i).evaluate((el) => {
      el.scrollIntoView({ block: 'center' })
      const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return el.contains(hit) ? '' : `${el.className} ${el.textContent!.slice(0, 20)} 被 ${hit?.className} 蓋住`
    })
    expect(seen).toBe('')
  }
  // 捲到最底：最後一行字也在選單上面
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  const gap = await page.evaluate(() => document.querySelector('.ml-tabbar')!.getBoundingClientRect().top - Math.max(...[...document.querySelectorAll('.ml-main *')]
    .filter((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim())).map((e) => e.getBoundingClientRect().bottom)))
  expect(gap).toBeGreaterThanOrEqual(8)
})

test('新介面：四格選單停在命盤，八字／紫微／星盤可切換；改生日帶著舊資料，改完重新排', async ({ page }) => {
  await page.goto(`${BASE}#/bazi`)
  await fillBirth(page, { date: '1990-05-15', clock: '08:30', gender: '女' })
  await page.getByTestId('ml-make-chart').click()
  await expect(page.getByTestId('ml-bz-head')).toBeVisible()
  await expect(page.locator('.ml-tabbar [aria-current=page]')).toHaveAttribute('href', '#/me')
  await expect(page.getByTestId('ml-me-bazi')).toHaveAttribute('aria-current', 'page')
  await page.getByTestId('ml-bz-redo').click()
  await expect(page.getByTestId('ml-birth-form')).toHaveAttribute('data-date', '1990-05-15')
  await fillBirth(page, { date: '1941-01-01', clock: '00:30' })
  await page.getByTestId('ml-make-chart').click()
  await expect(page.getByTestId('ml-bz-who')).toContainText('1941 年 1 月 1 日 00:30')
  await expect(page.getByTestId('ml-bz-judge-strength').locator('.ml-bz-val')).toHaveText('弱')
  await page.getByTestId('ml-me-ziwei').click()
  await expect(page.getByTestId('ml-who')).toContainText('1941 年 1 月 1 日')
  await page.getByTestId('ml-me-bazi').click()
  await expect(page.getByTestId('ml-bz-who')).toContainText('1941 年 1 月 1 日')
})

test('文昌、月老都是大圖，靠邊那側貼齊畫面邊緣', async ({ page }) => {
  for (const w of [390, 820, 1440]) {
    await page.setViewportSize({ width: w, height: 900 })
    await page.goto(CHART.low)
    for (const id of ['work', 'love']) {
      const img = page.getByTestId(`ml-bz-${id}`).locator('img')
      await img.scrollIntoViewIfNeeded()
      await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThanOrEqual(600)
      const r = (await img.boundingBox())!
      expect(r.height).toBeGreaterThanOrEqual(430)
      if (id === 'work' || w === 390) expect(Math.abs(r.x)).toBeLessThan(1)
      if (id === 'love' || w === 390) expect(Math.abs(r.x + r.width - w)).toBeLessThan(1)
    }
  }
})

for (const size of SIZES) {
  test(`版面：${size.name} ${size.width} 寬，各種盤與 AI 解讀打開後都不破版、字 ≥15px`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    const check = async (what: string) => {
      expect(await checkLayout(page), what).toEqual([])
      expect(await checkContrast(page, '.ml-bazi'), what).toEqual([])
      const small = await page.locator('.ml-bazi *').evaluateAll((els) => els
        .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && e.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(e).fontSize) < 15)
        .map((e) => `${e.className} ${e.textContent!.slice(0, 20)} ${getComputedStyle(e).fontSize}`))
      expect(small, what).toEqual([])
    }
    await setup(page, (b) => ({ body: b.mode === 'followup' ? { followup: { action: 'answer', text: '先把手上的事做完', basis: ['月支七殺'], cards: card } } : reading(b.tone, '慢慢來，先把一件事做完。') }))
    for (const [name, u] of Object.entries(CHART)) {
      await page.goto(u); await page.reload()
      await expect(page.getByTestId('ml-bz-judge')).toBeVisible()
      await page.getByTestId('ml-bz-terms-open').click()
      await check(name)
    }
    await page.goto(CHART.low); await page.reload()
    await page.getByTestId('ml-context-open').click()
    await go(page)
    await expect(page.getByTestId('ml-ai-reading')).toBeVisible()
    await check('解讀')
    await page.getByTestId('ml-followup-input').fill('那我該怎麼做')
    await page.getByTestId('ml-followup-send').click()
    await expect(page.getByTestId('ml-followup-item')).toHaveCount(1)
    await check('追問')
  })
}
