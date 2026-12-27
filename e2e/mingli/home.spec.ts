import { test, expect } from './checks'
import { BASE, DEFAULT_QUESTION, checkLayout, prepare, settled } from './checks'

// 2026-11-30 首頁 v2：上方「墨・東方／星・西方」切換；墨＝神明主題報告＋梅花紫微，星＝今日一牌＋星座＋塔羅；兩面都能問一件事
test.use({ viewport: { width: 390, height: 844 } })

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepare(page)
  await page.goto(BASE)
  await expect(page.getByTestId('ml-home')).toBeVisible()
})

const toStar = async (page: import('playwright/test').Page) => {
  await page.getByTestId('ml-side-star').click()
  await expect(page.getByTestId('ml-home')).toHaveAttribute('data-side', 'star')
}

// 等畫面真的停穩：另一面拿掉了、字型到了、沒有動畫在跑。不用秒數猜，電腦忙的時候才不會誤判
const still = async (page: import('playwright/test').Page) => {
  await expect(page.locator('.ml-hm-track')).toBeVisible()
  await expect(page.locator('.ml-hm-track')).not.toHaveAttribute('data-moving')
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await settled(page)
}

test('預設在墨：梅花、紫微方法卡在，奇門不是按鈕；12 個星座頭像都連到該星座今日運勢', async ({ page }) => {
  await expect(page.getByTestId('ml-side-ink')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('ml-go-meihua')).toBeVisible()
  await expect(page.getByTestId('ml-go-ziwei')).toBeVisible()
  await expect(page.locator('button, a[href]').filter({ hasText: '奇門' })).toHaveCount(0)
  const hrefs = await page.locator('a.ml-hm-z').evaluateAll((els) => els.map((e) => e.getAttribute('href')))
  expect(hrefs).toHaveLength(12)
  for (const h of hrefs) expect(h).toMatch(/^#\/horoscope\?sign=[a-z]+$/)
})

test('切到星：今日一牌、塔羅主題卡出現，墨那面不能點；重新整理記得在星、離開首頁不影響其他頁', async ({ page }) => {
  await toStar(page)
  await expect(page.getByTestId('ml-side-star')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('ml-door-daily')).toHaveAttribute('href', '#/daily')
  await expect(page.getByTestId('ml-tarot-theme')).toHaveCount(3)
  await expect(page.locator('.ml-hm-ink')).toHaveAttribute('inert', '')
  expect(await page.evaluate(() => document.documentElement.dataset.mlSide)).toBe('star')
  await page.reload()
  await expect(page.getByTestId('ml-home')).toHaveAttribute('data-side', 'star')
  await page.goto(`${BASE}#/records`)
  await expect(page.getByTestId('ml-home')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.dataset.mlSide)).toBeUndefined()
})

test('切換後另一面收起來，頁面高度跟著目前那一面', async ({ page }) => {
  await toStar(page)
  await expect(page.locator('.ml-hm-ink')).toHaveAttribute('data-off', 'true')
  await expect(page.locator('.ml-hm-ink')).toBeHidden()
  await page.getByTestId('ml-side-ink').click()
  await expect(page.locator('.ml-hm-star')).toHaveAttribute('data-off', 'true')
  await expect(page.locator('.ml-hm-star')).toBeHidden()
  expect(await page.locator('.ml-hm-ink').evaluate((e) => e.getBoundingClientRect().height)).toBeGreaterThan(400)
})

test('點煩惱字卡：只填問題、標推薦，不跳頁', async ({ page }) => {
  await page.getByTestId('ml-worry').filter({ hasText: /^工作$/ }).click()
  await expect(page.getByTestId('ml-question')).toHaveValue('工作上這件事接下來會怎樣？')
  await expect(page.getByTestId('ml-go-meihua')).toHaveAttribute('data-rec', 'true')
  await expect(page.getByTestId('ml-go-ziwei')).not.toHaveAttribute('data-rec')
  await expect(page.getByTestId('ml-home-hint')).toHaveText('推薦用梅花易數，按「幫我挑方法」就開始。')
  await expect(page).not.toHaveURL(/#\/(tarot|meihua|ziwei)/)
  await page.getByTestId('ml-worry').filter({ hasText: /^今年運勢$/ }).click()
  await expect(page.getByTestId('ml-go-ziwei')).toHaveAttribute('data-rec', 'true')
  await expect(page.getByTestId('ml-go-meihua')).not.toHaveAttribute('data-rec')
})

test('星那面點字卡、改問題，按「幫我挑方法」帶著改過的問題進推薦的塔羅（最多 2 步）', async ({ page }) => {
  await toStar(page)
  await page.getByTestId('ml-worry').filter({ hasText: /^感情$/ }).click()
  await page.getByTestId('ml-question').fill(DEFAULT_QUESTION)
  await page.getByTestId('ml-pick').click()
  await expect(page).toHaveURL(/#\/tarot$/)
  await expect(page.getByTestId('ml-question-input')).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(DEFAULT_QUESTION)
})

test('問題在兩面共用：墨那面打的字，切到星還在', async ({ page }) => {
  await page.getByTestId('ml-question').fill('兩面共用')
  await toStar(page)
  await expect(page.getByTestId('ml-question')).toHaveValue('兩面共用')
})

test('沒點字卡按「幫我挑方法」：墨那面進梅花、星那面進塔羅，說明文字講的跟實際一樣', async ({ page }) => {
  await expect(page.getByTestId('ml-home-hint')).toContainText('直接按就用梅花易數')
  await page.getByTestId('ml-question').fill(DEFAULT_QUESTION)
  await page.getByTestId('ml-pick').click()
  await expect(page).toHaveURL(/#\/meihua$/)
  await page.goto(BASE)
  await toStar(page)
  await expect(page.getByTestId('ml-home-hint')).toContainText('直接按就用塔羅')
  await page.getByTestId('ml-question').fill(DEFAULT_QUESTION)
  await page.getByTestId('ml-pick').click()
  await expect(page).toHaveURL(/#\/tarot$/)
})

test('塔羅主題卡：直接帶著卡上的問題進塔羅', async ({ page }) => {
  await toStar(page)
  await page.getByTestId('ml-tarot-theme').first().click()
  await expect(page).toHaveURL(/#\/tarot$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('他現在對我是什麼想法？')
})

test('神明海報：還沒做，點了顯示準備中、不跳頁', async ({ page }) => {
  await page.getByTestId('ml-god-yuelao').click()
  await expect(page.getByTestId('ml-god-soon')).toHaveText('月老的「今年的感情運」正在準備，很快就上線。')
  await expect(page).not.toHaveURL(/#\/(tarot|meihua|ziwei|daily)/)
})

for (const m of ['meihua', 'pick']) {
  test(`問題空白按${m === 'pick' ? '「幫我挑方法」' : '梅花'}：留在首頁、顯示提示並聚焦輸入框`, async ({ page }) => {
    await page.getByTestId('ml-question').fill('   ')
    await page.getByTestId(m === 'pick' ? 'ml-pick' : 'ml-go-meihua').click()
    await expect(page.getByTestId('ml-home-need')).toHaveText('先寫下你想問的事')
    await expect(page.getByTestId('ml-question')).toBeFocused()
    await expect(page.getByTestId('ml-home')).toBeVisible()
    await page.getByTestId('ml-question').fill('a')
    await expect(page.getByTestId('ml-home-need')).toHaveCount(0)
  })
}

test('紫微不用問題也能進', async ({ page }) => {
  await page.getByTestId('ml-go-ziwei').click()
  await expect(page).toHaveURL(/#\/ziwei$/)
})

test('頂部日期：幾月幾日・節氣名稱（不寫第幾天）', async ({ page }) => {
  await expect(page.getByTestId('ml-today')).toHaveText(/^\d{1,2} 月 \d{1,2} 日・[^第]{2}$/)
})

for (const size of [{ width: 390, height: 844 }, { width: 820, height: 1180 }, { width: 1180, height: 820 }, { width: 1440, height: 960 }]) {
  test(`${size.width}×${size.height} 墨、星兩面版面檢查都沒有問題`, async ({ page }) => {
    await page.setViewportSize(size)
    await page.reload()
    await still(page)
    expect(await checkLayout(page)).toEqual([])
    await toStar(page)
    await still(page)
    expect(await checkLayout(page)).toEqual([])
  })
}

test('減少動態：切換不跑墨跡放大動畫', async ({ page }) => {
  await toStar(page)
  const d = await page.locator('.ml-hm-blot-star').evaluate((e) => parseFloat(getComputedStyle(e).transitionDuration))
  expect(d).toBeLessThan(0.05)
})

test('一般動態：墨跡約 0.95 秒、內容左右滑 0.8 秒', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await toStar(page)
  expect(await page.locator('.ml-hm-blot-star').evaluate((e) => getComputedStyle(e).transitionDuration)).toBe('0.95s')
  await expect.poll(() => page.locator('.ml-hm-track').evaluate((e) => getComputedStyle(e).transitionDuration)).toBe('0.8s')
  // 滑完拿掉另一面、不留滑動
  await expect(page.locator('.ml-hm-track')).not.toHaveAttribute('data-moving')
})

test('西切東也有滑動：先停在星那面，再往右滑回墨', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  // 首頁用計時器收掉滑動；換成假時鐘，電腦忙的時候計時器才不會搶在滑動前面跑完
  const t0 = new Date('2026-06-01T12:00:00+08:00').getTime()
  await page.clock.install({ time: t0 })
  await page.reload()
  await toStar(page)
  await expect(page.locator('.ml-hm-track')).not.toHaveAttribute('data-moving')
  await page.clock.pauseAt(t0 + 3600_000)
  // 滑動一開始就停住，直接量它在開頭、中間、結尾的位置：不靠每隔幾毫秒量一次，電腦再忙結果都一樣
  await page.locator('.ml-hm-track').evaluate((el) => {
    el.addEventListener('transitionrun', (e) => {
      const slide = e.target === el && el.getAnimations()[0]
      if (!slide) return
      slide.pause()
      const xs = [0, 0.5, 1].map((p) => { slide.currentTime = 800 * p - (p === 1 ? 0.01 : 0); return new DOMMatrix(getComputedStyle(el).transform).m41 })
      ;(window as unknown as { __slide: number[] }).__slide = xs
      slide.currentTime = 0
      slide.play()
    }, { once: true })
  })
  await page.getByTestId('ml-side-ink').click()
  await page.clock.runFor(100)
  const xs = await (await page.waitForFunction(() => (window as unknown as { __slide?: number[] }).__slide)).jsonValue() as number[]
  // 一開始在星那面（往左推了一整個畫面寬），中間在半路，最後回到 0
  expect(xs[0]).toBeLessThan(-300)
  expect(xs[1]).toBeGreaterThan(xs[0] + 10)
  expect(xs[1]).toBeLessThan(-10)
  expect(Math.abs(xs[2])).toBeLessThan(1)
  await expect(page.getByTestId('ml-home')).toHaveAttribute('data-side', 'ink')
  await page.clock.runFor(1000)
  await expect(page.locator('.ml-hm-track')).not.toHaveAttribute('data-moving')
})

test('舊網址 #/qimen 與未知網址一律導回首頁', async ({ page }) => {
  for (const hash of ['#/qimen', '#/qimen/chart', '#/nowhere']) {
    await page.goto(BASE + hash)
    await expect(page).toHaveURL(/#\/$/)
    await expect(page.getByTestId('ml-home')).toBeVisible()
  }
})

test('大標題換行平均分配（text-wrap: balance），最後一行不會只剩一兩個字', async ({ page }) => {
  const wrap = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).textWrapStyle || getComputedStyle(el).textWrap)
  expect(await wrap('.ml-hm-title')).toContain('balance')
  await page.goto(`${BASE}#/privacy`)
  expect(await wrap('.ml-page-title')).toContain('balance')
})

test('東方今日黃曆：宜、忌、財神喜神方位、沖煞都有，而且是繁體', async ({ page }) => {
  const alm = page.getByTestId('ml-home-almanac')
  await expect(alm).toBeVisible()
  await expect(alm).toContainText('宜')
  await expect(alm).toContainText('忌')
  await expect(alm).toContainText('財神')
  await expect(alm).toContainText('喜神')
  await expect(alm).toContainText(/沖.・煞./)
  await expect(alm).toContainText(/.年 ..月 ..日/)
  expect(await alm.innerText()).not.toMatch(/[开纳东财门动龙黄]/)
})

test('上次問的事：沒有紀錄不顯示；有紀錄顯示最新一筆，點了到紀錄頁', async ({ page }) => {
  await expect(page.getByTestId('ml-home-last')).toHaveCount(0)
  const rec = (id: string, at: number, question: string) => ({ id, kind: 'tarot', at, question, title: '權杖六 正位', level: '吉', tone: 'good', facts: {}, reading: null, verdict: `${question}的結論`, followups: [] })
  await page.evaluate(async (list) => {
    await new Promise((ok) => { const q = indexedDB.open('keyval-store'); q.onsuccess = () => { const tx = q.result.transaction('keyval', 'readwrite'); tx.objectStore('keyval').put(list, 'ml-records'); tx.oncomplete = ok } })
  }, [rec('a', Date.now() - 3 * 86400000, '舊的問題'), rec('b', Date.now() - 60000, '新的問題')])
  await page.reload()
  const last = page.getByTestId('ml-home-last')
  await expect(last).toContainText('上次問的事・今天・塔羅')
  await expect(last).toContainText('新的問題')
  await expect(last).toContainText('新的問題的結論')
  await last.click()
  await expect(page).toHaveURL(/#\/records$/)
})
