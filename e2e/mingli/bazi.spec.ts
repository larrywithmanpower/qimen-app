import type { Page } from 'playwright/test'
import { BASE, SIZES, checkContrast, checkLayout, expect, pickDate, prepare, test } from './checks'

// 四柱八字：命盤表、大運流年、生辰三種盤共用一份（虛構生辰）
test.use({ viewport: { width: 390, height: 844 } })
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepare(page)
})

const SAMPLE = `${BASE}#/bazi?d=1990-05-15&t=08:30&g=女`
const row = (page: Page, id: string) => page.getByTestId(`ml-bz-row-${id}`).locator('td')
  .evaluateAll((els) => els.map((e) => (e.querySelector('.ml-bz-item') ? [...e.querySelectorAll('.ml-bz-item')].map((x) => x.textContent).join(' ') : e.textContent)))
const cells = (page: Page, id: string) => page.getByTestId(id).evaluateAll((els) => els.map((e) => e.textContent!.replace(/\s+/g, '')))

const readKey = (page: Page, key: string) => page.evaluate((k) => new Promise<unknown>((done) => {
  const open = indexedDB.open('keyval-store')
  open.onerror = () => done(null)
  open.onsuccess = () => {
    if (!open.result.objectStoreNames.contains('keyval')) return done(null)
    const q = open.result.transaction('keyval').objectStore('keyval').get(k)
    q.onsuccess = () => done(q.result ?? null)
    q.onerror = () => done(null)
  }
}), key)

// 模擬舊版已經存過的資料：直接寫進 idb-keyval 的預設資料庫，再打開頁面
async function seed(page: Page, data: Record<string, unknown>) {
  await page.goto(`${BASE}#/`)
  await page.evaluate((d) => new Promise<void>((done, fail) => {
    const open = indexedDB.open('keyval-store')
    open.onupgradeneeded = () => { open.result.createObjectStore('keyval') }
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('keyval', 'readwrite')
      for (const [k, v] of Object.entries(d)) tx.objectStore('keyval').put(v, k)
      tx.oncomplete = () => { open.result.close(); done() }
      tx.onerror = () => fail(tx.error)
    }
  }), data)
}
const visit = async (page: Page, hash: string) => { await page.goto(`${BASE}${hash}`); await page.reload() }

test('設計稿範例（女 1990-05-15 08:30）：命盤表每一格', async ({ page }) => {
  await page.goto(SAMPLE)
  await expect(page.getByTestId('ml-bz-table')).toHaveAttribute('data-cols', '4')
  // 讀的順序：年、月、日、時
  expect(await row(page, 'god')).toEqual(['比肩', '劫財', '日主', '比肩'])
  expect(await row(page, 'stem')).toEqual(['庚', '辛', '庚', '庚'])
  expect(await row(page, 'branch')).toEqual(['午', '巳', '辰', '辰'])
  expect(await row(page, 'hidden')).toEqual(['丁 己', '丙 庚 戊', '戊 乙 癸', '戊 乙 癸'])
  expect(await row(page, 'subgod')).toEqual(['正官 正印', '七殺 比肩 偏印', '偏印 正財 傷官', '偏印 正財 傷官'])
  expect(await row(page, 'stage')).toEqual(['沐浴', '長生', '養', '養'])
  expect(await row(page, 'nayin')).toEqual(['路旁土', '白蠟金', '白蠟金', '白蠟金'])
  expect(await row(page, 'stars')).toEqual(['—', '—', '魁罡 華蓋', '華蓋'])
  expect(await row(page, 'relations')).toEqual(['—', '—', '辰辰自刑', '辰辰自刑'])
  await expect(page.getByTestId('ml-bz-void')).toHaveText('空亡在申、酉，這張盤沒有碰到。')
  await expect(page.getByTestId('ml-bz-elements')).toHaveText(/木2火2土4金5水2/)
  await expect(page.getByTestId('ml-bz-method')).toContainText('以出生地時鐘時間排盤')
  // 年柱在最右邊
  const x = await page.getByTestId('ml-bz-row-stem').locator('td').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left))
  expect([...x].sort((a, b) => b - a)).toEqual(x)
})

test('設計稿範例：大運 9 步、丁丑大運十年；點一步換那十年', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-06-01T12:00:00+08:00'))
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto(SAMPLE)
  await expect(page.getByTestId('ml-bz-step')).toHaveCount(9)
  expect(await cells(page, 'ml-bz-step')).toEqual([
    '4歲庚辰比肩偏印1993', '14歲己卯正印正財2003', '24歲戊寅偏印偏財2013', '34歲丁丑正官正印2023', '44歲丙子七殺傷官2033',
    '54歲乙亥正財食神2043', '64歲甲戌偏財偏印2053', '74歲癸酉傷官劫財2063', '84歲壬申食神比肩2073'])
  const on = page.locator('[data-testid=ml-bz-step][aria-pressed=true]')
  await expect(on).toHaveCount(1)
  await expect(on).toContainText('34 歲')
  expect(await cells(page, 'ml-bz-year')).toEqual([
    '2023癸卯傷官正財', '2024甲辰偏財偏印', '2025乙巳正財七殺', '2026丙午七殺正官', '2027丁未正官正印',
    '2028戊申偏印比肩', '2029己酉正印劫財', '2030庚戌比肩偏印', '2031辛亥劫財食神', '2032壬子食神傷官'])
  await expect(page.locator('[data-testid=ml-bz-year][data-now]')).toContainText('2026')
  // 由右往左
  const x = await page.getByTestId('ml-bz-step').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left))
  expect([...x].sort((a, b) => b - a)).toEqual(x)
  await page.getByTestId('ml-bz-step').nth(4).click()
  await expect(page.getByTestId('ml-bz-years-title')).toContainText('丙子大運裡的十年')
  expect((await cells(page, 'ml-bz-year'))[0]).toBe('2033癸丑傷官正印')
  await expect(page.locator('[data-testid=ml-bz-year][data-now]')).toHaveCount(0)
})

test('從首頁進八字：填生辰 → 出盤 → 重整還在 → 清除', async ({ page }) => {
  await page.goto(BASE)
  await page.getByTestId('ml-go-bazi').click()
  await expect(page.getByTestId('ml-bazi')).toHaveAttribute('data-phase', 'form')
  await expect(page.getByTestId('ml-bz-make')).toBeDisabled()
  await pickDate(page, '1990-05-15', 'ml-bz-date')
  await page.getByTestId('ml-bz-time').fill('08:30')
  await page.getByTestId('ml-bz-gender-女').click()
  await page.getByTestId('ml-bz-make').click()
  await expect(page.getByTestId('ml-bz-who')).toContainText('1990 年 5 月 15 日・08:30・女')
  await page.reload()
  await expect(page.getByTestId('ml-bazi')).toHaveAttribute('data-phase', 'chart')
  await page.getByTestId('ml-bz-clear').click()
  await expect(page.getByTestId('ml-bazi')).toHaveAttribute('data-phase', 'form')
  expect(await readKey(page, 'ml-person')).toBeNull()
})

test('只知道時辰、不知道時辰、離交界太近：都排得出來並提醒', async ({ page }) => {
  await visit(page, '#/bazi?d=1990-05-15&t=4&g=女')
  await expect(page.getByTestId('ml-bz-table')).toHaveAttribute('data-cols', '4')
  expect(await row(page, 'stem')).toEqual(['庚', '辛', '庚', '庚'])
  await expect(page.getByTestId('ml-bz-warn')).toHaveCount(0)
  // 不知道時辰：三柱，不猜時柱，起運要說明
  await visit(page, '#/bazi?d=1990-05-15&t=unknown&g=女')
  await expect(page.getByTestId('ml-bz-table')).toHaveAttribute('data-cols', '3')
  await expect(page.getByTestId('ml-bz-warn')).toContainText('時辰')
  await expect(page.getByTestId('ml-bz-warn')).toContainText('起運')
  // 1990-05-06 是立夏換月當天，只知道時辰要提醒需要確切時間
  await visit(page, '#/bazi?d=1990-05-06&t=1&g=女')
  await expect(page.getByTestId('ml-bz-warn')).toContainText('立夏')
  // 8:55 離 9 點（辰巳交界）5 分鐘
  await visit(page, '#/bazi?d=1990-05-15&t=08:55&g=女')
  await expect(page.getByTestId('ml-bz-warn')).toContainText('離 9 點換時辰只差 5 分鐘')
})

test('填一次生日，三種盤都排得出來：八字 → 紫微直接出盤 → 星盤只問出生地', async ({ page }) => {
  await visit(page, '#/bazi')
  await pickDate(page, '1990-05-15', 'ml-bz-date')
  await page.getByTestId('ml-bz-time').fill('08:30')
  await page.getByTestId('ml-bz-gender-女').click()
  await page.getByTestId('ml-bz-make').click()
  await expect(page.getByTestId('ml-bz-table')).toBeVisible()
  await visit(page, '#/ziwei')
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  await visit(page, '#/me?v=astro')
  await expect(page.getByTestId('ml-prefill-note')).toContainText('1990 年 5 月 15 日・08:30')
  await expect(page.getByTestId('ml-astro-date')).toHaveCount(0)
  await expect(page.getByTestId('ml-astro-time')).toHaveCount(0)
  await page.getByTestId('ml-astro-make').click()
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'chart')
  // 再回八字、紫微，還是同一份
  await visit(page, '#/bazi')
  await expect(page.getByTestId('ml-bz-who')).toContainText('08:30・女')
  await visit(page, '#/ziwei')
  await expect(page.getByTestId('ml-chart')).toBeVisible()
})

test('舊版只存過紫微（ml-birth）：紫微、八字直接出盤，舊資料原樣還在', async ({ page }) => {
  const old = { solarDate: '1990-05-15', timeIndex: 4, gender: '女' }
  await seed(page, { 'ml-birth': old })
  await visit(page, '#/ziwei')
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  await visit(page, '#/bazi')
  await expect(page.getByTestId('ml-bz-who')).toContainText('1990 年 5 月 15 日・辰時・女')
  await expect(page.getByTestId('ml-bz-table')).toBeVisible()
  expect(await row(page, 'branch')).toEqual(['午', '巳', '辰', '辰'])
  await visit(page, '#/me?v=astro')
  await expect(page.getByTestId('ml-prefill-note')).toContainText('1990 年 5 月 15 日')
  await expect(page.getByTestId('ml-astro-time')).toBeVisible()
  expect(await readKey(page, 'ml-birth')).toEqual(old)
})

test('舊版只存過星盤（ml-natal）：星盤直接出盤，八字、紫微只問性別', async ({ page }) => {
  const old = { date: '1990-05-15', time: '08:30', cityId: 'taipei' }
  await seed(page, { 'ml-natal': old })
  await visit(page, '#/me?v=astro')
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'chart')
  await visit(page, '#/bazi')
  await expect(page.getByTestId('ml-prefill-note')).toContainText('1990 年 5 月 15 日・08:30')
  await expect(page.getByTestId('ml-bz-date')).toHaveCount(0)
  await expect(page.getByTestId('ml-bz-time')).toHaveCount(0)
  await page.getByTestId('ml-bz-gender-女').click()
  await page.getByTestId('ml-bz-make').click()
  await expect(page.getByTestId('ml-bz-who')).toContainText('08:30・女')
  await visit(page, '#/ziwei')
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  expect(await readKey(page, 'ml-natal')).toEqual(old)
})

test('舊版兩邊生日不一樣：請使用者選一份，另一份留著可以換回來', async ({ page }) => {
  await seed(page, {
    'ml-birth': { solarDate: '1990-05-15', timeIndex: 4, gender: '女' },
    'ml-natal': { date: '1975-07-01', time: '14:20', cityId: 'taipei' },
  })
  await visit(page, '#/bazi')
  await expect(page.getByTestId('ml-birth-pick')).toHaveCount(2)
  expect(await checkLayout(page)).toEqual([])
  await page.getByTestId('ml-birth-pick').first().click()
  await expect(page.getByTestId('ml-bz-who')).toContainText('1990 年 5 月 15 日')
  await page.getByTestId('ml-birth-swap').click()
  await expect(page.getByTestId('ml-prefill-note')).toContainText('1975 年 7 月 1 日・14:20')
  await visit(page, '#/me?v=astro')
  await expect(page.getByTestId('ml-astro-who')).toContainText('1975 年 7 月 1 日')
})

test('排盤與存檔全程沒有任何請求帶出生日、時間', async ({ page }) => {
  const seen: string[] = []
  page.on('request', (r) => seen.push(decodeURIComponent(`${r.url()}\n${JSON.stringify(r.headers())}\n${r.postData() ?? ''}`)))
  page.on('websocket', (ws) => ws.on('framesent', (f) => seen.push(String(f.payload))))
  await visit(page, '#/bazi')
  await pickDate(page, '1990-05-15', 'ml-bz-date')
  await page.getByTestId('ml-bz-time').fill('08:37')
  await page.getByTestId('ml-bz-gender-女').click()
  await page.getByTestId('ml-bz-make').click()
  await page.getByTestId('ml-bz-step').nth(5).click()
  await visit(page, '#/me?v=astro')
  await page.getByTestId('ml-astro-make').click()
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'chart')
  await visit(page, '#/ziwei')
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  expect(seen.length).toBeGreaterThan(5) // 確定真的有在記
  const forms = ['1990-05-15', '1990-5-15', '1990/05/15', '1990/5/15', '19900515', '1990年5月15日', '1990 年 5 月 15 日', '08:37']
  expect(seen.filter((s) => forms.some((f) => s.includes(f)))).toEqual([])
  const local = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))
  expect(local).not.toContain('1990')
})

for (const size of SIZES) {
  test(`版面：${size.name} ${size.width} 寬，表單與命盤沒有橫向捲動、字 ≥15px、可點 ≥44px、對比 ≥4.5`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    const check = async (what: string) => {
      expect(await checkLayout(page), what).toEqual([])
      expect(await checkContrast(page, '.ml-bazi'), what).toEqual([])
      const small = await page.locator('.ml-bazi *').evaluateAll((els) => els
        .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && parseFloat(getComputedStyle(e).fontSize) < 15)
        .map((e) => `${e.textContent} ${getComputedStyle(e).fontSize}`))
      expect(small, what).toEqual([])
    }
    await visit(page, '#/bazi')
    for (const m of ['clock', 'hour', 'unknown']) {
      await page.getByTestId(`ml-bz-mode-${m}`).click()
      await check(`表單 ${m}`)
    }
    await visit(page, SAMPLE.slice(BASE.length))
    await expect(page.getByTestId('ml-bz-table')).toBeVisible()
    await check('命盤')
    // 1940～2024 裡刑沖合害、神煞字最多的兩種（虛構生辰）
    for (const [d, t] of [['1944-01-25', '12:30'], ['1940-10-01', '20:30']]) {
      await visit(page, `#/bazi?d=${d}&t=${t}&g=女`)
      await expect(page.getByTestId('ml-bz-table')).toBeVisible()
      await check(`命盤（字多）${d}`)
    }
  })
}
