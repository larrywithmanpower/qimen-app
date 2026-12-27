import { BASE, expect, getStored, prepare, putStored, test } from './checks'

// 舊版資料換到新版：先照舊格式寫進裝置，再開新版每一頁，資料一筆不少、內容一字不變
test.use({ viewport: { width: 390, height: 844 } })

const NOW = Date.UTC(2026, 10, 27, 4, 0, 0) // 台灣 2026-11-27 中午
const DAY = 86400_000
const KINDS = ['meihua', 'tarot', 'combo'] as const

// 舊格式紀錄（欄位照改版前的 records.ts）：100 筆沒有預測、300 筆有預測（其中 90 筆已對過答案、一部分到期、一部分沒到期）
const plain = Array.from({ length: 100 }, (_, i) => {
  const kind = KINDS[i % 3]
  return {
    id: `${kind}-p${i}`, kind, at: NOW - i * 3600_000 - 1, question: `一般題目 ${i}，「標點」與 emoji 🙂 都要留`, title: kind === 'tarot' ? '愚者 正位・正義 逆位・星星 正位' : '雷地豫 → 天地否', level: '小凶', tone: '凶',
    facts: { n: i, nested: { a: [1, 2, i] } }, verdict: `範本結論 ${i}`, followups: [], reading: null,
    ...(i % 5 === 0 ? { context: `近況 ${i}` } : {}),
    ...(kind === 'combo' ? { sources: [`meihua-p${i}`, `tarot-p${i}`], combo: { meihuaTitle: '雷地豫', meihuaLevel: '平', tarotTitle: '愚者 正位', tarotQuestion: `塔羅題目 ${i}` } } : {}),
  }
})
const tracked = Array.from({ length: 300 }, (_, i) => {
  const kind = KINDS[i % 3]
  const due = new Date(NOW + (i % 2 ? -1 : 1) * (1 + (i % 20)) * DAY).toISOString().slice(0, 10)
  return {
    id: `${kind}-t${i}`, kind, at: NOW - i * 3600_000 - 60_000, question: `有預測的題目 ${i}`, title: '雷地豫', level: '吉', tone: '吉',
    facts: { n: i }, verdict: `結論 ${i}`,
    reading: { verdict: `AI 結論 ${i}`, tone: '吉', paragraphs: [{ title: '答案', text: `內文 ${i}`, basis: ['依據'], cards: [{ id: 'c1', title: '卡', source: '來源' }] }], prediction: { claim: `預測 ${i}`, dueDate: due } },
    followups: i % 7 === 0 ? [{ q: `追問 ${i}`, a: { action: 'answer', text: `回答 ${i}`, basis: ['依據'], cards: [] } }] : [],
    ...(i % 10 < 3 ? { outcome: { result: (['hit', 'miss', 'unsure'] as const)[i % 3], at: NOW - DAY } } : {}),
    ...(kind === 'combo' ? { sources: [`meihua-t${i}`, `tarot-t${i}`], combo: { meihuaTitle: '雷地豫', meihuaLevel: '平', tarotTitle: '愚者 正位', tarotQuestion: `塔羅題目 ${i}` } } : {}),
  }
})
const RECORDS = [...plain, ...tracked]

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepare(page)
  await page.clock.setFixedTime(NOW)
  await page.goto(`${BASE}#/`)
  await expect(page.getByTestId('ml-home')).toBeVisible()
})

test('紀錄 400 筆（一般 100、有預測 300、已對過 90）＋生日：新版每頁開過一輪，內容一字不變、列表一筆不少', async ({ page }) => {
  test.setTimeout(90_000)
  const person = { current: { date: '1990-07-05', clock: '08:15', timeIndex: 4, gender: '男', cityId: 'taipei' }, others: [{ date: '1988-02-03', clock: 'unknown', timeIndex: 'unknown', gender: '女', cityId: null }], undecided: false }
  await putStored(page, { 'ml-records': RECORDS, 'ml-person': person })
  await page.reload()
  for (const h of ['#/', '#/ask', '#/birth', '#/me', '#/bazi', '#/ziwei', '#/astro', '#/accuracy', '#/records']) {
    await page.goto(`${BASE}${h}`)
    await expect(page.locator('.ml-main h1, .ml-main h2, .ml-main form').first()).toBeAttached()
  }
  await page.reload()
  // 逐字比對：JSON 文字完全相同
  expect(JSON.stringify(await getStored(page, 'ml-records'))).toBe(JSON.stringify(RECORDS))
  expect(await getStored(page, 'ml-person')).toEqual(person)

  // 畫面：一直按「看更多」到底，400 筆都列得出來
  await page.getByTestId('ml-rc-tab-asked').click()
  const older = page.getByTestId('ml-rec-older')
  while (await older.count()) await older.click()
  await expect(page.getByTestId('ml-rec')).toHaveCount(400)
  const shown = await page.getByTestId('ml-rec-q').allTextContents()
  for (const r of RECORDS) expect(shown.some((t) => t.includes(r.question)), r.question).toBe(true)
  expect(JSON.stringify(await getStored(page, 'ml-records'))).toBe(JSON.stringify(RECORDS))

  // 對一次答案會整份重寫：還是 400 筆，其他 399 筆內容不變
  await page.getByTestId('ml-rc-tab-due').click()
  const due = page.getByTestId('ml-acc-due').first()
  const id = await due.getAttribute('data-id')
  await due.getByRole('button', { name: '說中了' }).click()
  await expect.poll(async () => (await getStored(page, 'ml-records') as { id: string; outcome?: { result: string } }[]).find((r) => r.id === id)?.outcome?.result).toBe('hit')
  const after = await getStored(page, 'ml-records') as { id: string }[]
  expect(after).toHaveLength(400)
  const byId = new Map(after.map((r) => [r.id, r]))
  for (const r of RECORDS) if (r.id !== id) expect(byId.get(r.id)).toEqual(r)
})

test('更舊的 ml-birth、ml-natal（同一天）：合成一份，紫微與星盤直接出盤，原本兩筆原樣留著', async ({ page }) => {
  const birth = { solarDate: '1990-07-05', timeIndex: 4, gender: '男' }
  const natal = { date: '1990-07-05', time: '08:15', cityId: 'taipei' }
  await putStored(page, { 'ml-birth': birth, 'ml-natal': natal })
  await page.goto(`${BASE}#/ziwei`)
  await page.reload()
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  await page.goto(`${BASE}#/astro`)
  await expect(page.getByTestId('ml-astro-big3')).toContainText('上升')
  await page.goto(`${BASE}#/bazi`)
  await expect(page.getByTestId('ml-birth-form')).toHaveCount(0)
  expect(await getStored(page, 'ml-birth')).toEqual(birth)
  expect(await getStored(page, 'ml-natal')).toEqual(natal)
})

test('更舊的兩筆生日不一樣：請使用者選，另一份換得回來、原本兩筆不變', async ({ page }) => {
  const birth = { solarDate: '1990-07-05', timeIndex: 4, gender: '男' }
  const natal = { date: '1985-03-12', time: '21:40', cityId: 'taipei' }
  await putStored(page, { 'ml-birth': birth, 'ml-natal': natal })
  await page.goto(`${BASE}#/astro`)
  await page.reload()
  await page.getByRole('button', { name: /1985/ }).first().click()
  await expect(page.getByTestId('ml-astro-big3')).toBeVisible()
  const stored = await getStored(page, 'ml-person') as { current: { date: string }; others: { date: string }[] }
  expect(stored.current.date).toBe('1985-03-12')
  expect(stored.others.map((o) => o.date)).toEqual(['1990-07-05'])
  expect(await getStored(page, 'ml-birth')).toEqual(birth)
  expect(await getStored(page, 'ml-natal')).toEqual(natal)
})
