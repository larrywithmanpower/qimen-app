import { test, expect } from './checks'
import { BASE, prepare } from './checks'

// 東方動畫：墨暈、筆劃、蓋印同一套。第一次完整、之後縮短；點一下跳過；減少動態效果只淡入
test.use({ viewport: { width: 390, height: 844 } })
const CHART = `${BASE}#/ziwei?d=1990-07-05&t=4&g=男`

test('紫微開盤：第一次完整（≤2 秒結束）、第二次縮短（≤0.7 秒）、命宮先亮', async ({ page }) => {
  await prepare(page)
  await page.goto(CHART)
  const chart = page.getByTestId('ml-chart')
  await expect(chart).toHaveAttribute('data-intro', 'full')
  // 命宮順序 0、最先亮；其他宮依序到 11
  const orders = await page.getByTestId('ml-palace').evaluateAll((els) => els.map((e) => [e.getAttribute('data-soul'), getComputedStyle(e).getPropertyValue('--i').trim()]))
  expect(orders.find(([soul]) => soul === 'true')![1]).toBe('0')
  expect(new Set(orders.map(([, i]) => i)).size).toBe(12)
  // 命盤裡最晚結束的動畫（最後一宮的主星、命宮蓋印）在 2 秒內
  const lastEnd = () => page.getByTestId('ml-chart').evaluate((c) => Math.max(...c.getAnimations({ subtree: true }).map((a) => {
    const t = a.effect!.getComputedTiming()
    return Number(t.delay) + Number(t.activeDuration)
  })))
  expect(await lastEnd()).toBeLessThanOrEqual(2000)
  await expect(chart).not.toHaveAttribute('data-intro', /./, { timeout: 3000 })

  await page.reload()
  await expect(chart).toHaveAttribute('data-intro', 'short')
  expect(await lastEnd()).toBeLessThanOrEqual(500)
  await expect(chart).not.toHaveAttribute('data-intro', /./, { timeout: 2000 })
})

test('紫微開盤：播放中點一下直接顯示結果；減少動態效果只淡入', async ({ page }) => {
  await prepare(page)
  await page.goto(CHART)
  const chart = page.getByTestId('ml-chart')
  await expect(chart).toHaveAttribute('data-intro', 'full')
  await page.getByTestId('ml-palace').first().click()
  await expect(chart).not.toHaveAttribute('data-intro', /./, { timeout: 200 })

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(() => localStorage.removeItem('ml-zw-intro-seen'))
  await page.reload()
  await expect(chart).toHaveAttribute('data-intro', 'full')
  const names = await page.getByTestId('ml-palace').first().evaluate((e) => getComputedStyle(e).animationName)
  expect(names).toBe('ml-zw-fade')
})

test('今日黃曆：每次進首頁捲到才寫字；印上是當天建星（黃道朱紅、黑道墨色）', async ({ page }) => {
  await prepare(page)
  // 重新整理時瀏覽器會回到上次捲的位置，這裡要每次都從頂端開始
  await page.addInitScript(() => { localStorage.setItem('ml-home-side', 'ink'); history.scrollRestoration = 'manual' })
  await page.goto(`${BASE}#/`)
  const seen = new Set<string>()
  const ZX: Record<string, string> = { '2026-12-01': '開', '2026-12-02': '閉', '2026-12-08': '定', '2026-12-22': '破' }
  for (const day of Object.keys(ZX)) {
    await page.clock.setFixedTime(new Date(`${day}T12:00:00+08:00`))
    for (let visit = 0; visit < 2; visit++) {
      await page.reload() // 網址一樣只差 hash 時 goto 不會重新載入
      const alm = page.getByTestId('ml-home-almanac')
      // 手機上黃曆在第一屏下面：還沒捲到不播
      await page.waitForTimeout(800)
      await expect(alm).not.toHaveAttribute('data-intro', /./)
      await alm.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      // 同一天第二次進來也照樣完整播
      await expect(alm).toHaveAttribute('data-intro', 'full')
      expect(await alm.locator('.ml-hm-alm-yj span:not(.ml-hm-alm-tag)').first().evaluate((e) => getComputedStyle(e).animationName)).toBe('ml-hm-write')
      const luck = (await alm.locator('.ml-hm-alm-luck').textContent())!.includes('黃道') ? '黃道' : '黑道'
      seen.add(luck)
      await expect(page.getByTestId('ml-alm-seal')).toHaveText(ZX[day])
      await expect(alm.locator('.ml-hm-alm-mark-k')).toHaveText(`${ZX[day]}日`)
      await expect(page.getByTestId('ml-alm-seal')).toHaveAttribute('data-luck', luck)
    }
  }
  expect([...seen].sort()).toEqual(['黃道', '黑道']) // 兩種印都有測到
})

test('今日黃曆：電腦版一打開就整張看得到，直接播（不會留一張空白黃曆）', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await prepare(page)
  await page.addInitScript(() => localStorage.setItem('ml-home-side', 'ink'))
  await page.goto(`${BASE}#/`)
  const alm = page.getByTestId('ml-home-almanac')
  await expect(alm).toHaveAttribute('data-intro', 'full')
  await page.waitForTimeout(2000)
  const op = await alm.locator('.ml-hm-alm-yj span:not(.ml-hm-alm-tag)').first().evaluate((e) => Number(getComputedStyle(e).opacity))
  expect(op).toBe(1)
})

test('東方方法卡：滑鼠移上去圖上暈開墨', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await prepare(page)
  await page.addInitScript(() => localStorage.setItem('ml-home-side', 'ink'))
  await page.goto(`${BASE}#/`)
  const card = page.getByTestId('ml-go-ziwei')
  const bloom = () => card.locator('.ml-hm-mimg').evaluate((e) => Number(getComputedStyle(e, '::before').opacity))
  expect(await bloom()).toBe(0)
  await card.hover()
  await expect.poll(bloom, { timeout: 1500 }).toBe(1)
})
