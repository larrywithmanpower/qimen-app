import { BASE, SIZES, checkContrast, checkLayout, expect, fillBirth, prepare, test } from './checks'

// 本命星盤與每日星座運勢：數字跟 astro-seek 對過的那組（1975-07-01 12:00 臺北，當年夏令時間）在畫面上顯示正確
test.use({ viewport: { width: 390, height: 844 } })
test.beforeEach(async ({ page }) => { await prepare(page) })

const TPE = '#/astro?d=1975-07-01&t=12:00&c=taipei'

test('1975 臺北夏令時間：上升處女座、10 顆行星的星座宮位跟 astro-seek 一致', async ({ page }) => {
  await page.goto(`${BASE}${TPE}`)
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'chart')
  await expect(page.getByTestId('ml-astro-asc')).toContainText('處女座')
  // astro-seek：處女 25°32′（我們跟它差 ≤1 分）
  await expect(page.getByTestId('ml-astro-row-asc')).toContainText(/處女 25°3[23]′/)
  const want: [string, RegExp, string][] = [
    ['sun', /巨蟹 8°4[01]′/, '第 10 宮'], ['moon', /牡羊 2°2[78]′/, '第 7 宮'], ['mercury', /雙子 17°5[01]′/, '第 9 宮'],
    ['venus', /獅子 23°2[45]′/, '第 11 宮'], ['mars', /牡羊 29°5[89]′/, '第 8 宮'], ['jupiter', /牡羊 21°3[67]′/, '第 7 宮'],
    ['saturn', /巨蟹 20°3[78]′/, '第 10 宮'], ['uranus', /天秤 28°2[23]′，逆行/, '第 2 宮'], ['neptune', /射手 9°(39|40)′，逆行/, '第 3 宮'],
    ['pluto', /天秤 6°3[23]′/, '第 1 宮'],
  ]
  for (const [id, pos, house] of want) {
    const row = page.getByTestId(`ml-astro-row-${id}`)
    await expect(row).toContainText(pos)
    await expect(row).toContainText(house)
  }
})

test('解說：太陽月亮上升、水金火、五顆星落宮、相位都有；每段依據的數字跟位置表一樣', async ({ page }) => {
  await page.goto(`${BASE}${TPE}`)
  await page.getByTestId('ml-astro-more').locator('summary').click() // 長版說明收在「更詳細的說明」
  for (const k of ['big3', 'personal', 'houses', 'aspects']) await expect(page.getByTestId(`ml-astro-sec-${k}`)).toBeVisible()
  await expect(page.getByTestId('ml-astro-sec-big3').getByTestId('ml-astro-item')).toHaveCount(3)
  await expect(page.getByTestId('ml-astro-sec-houses').getByTestId('ml-astro-item')).toHaveCount(5)
  // 依據字串裡的「X 在 Y座 d°m′（第 n 宮）」要跟表格同一顆星的位置一模一樣
  const basis = (await page.getByTestId('ml-astro-basis').allTextContents()).map((t) => t.replace(/^依據：?/, '依據'))
  const rows = await page.locator('[data-testid^="ml-astro-row-"]').allTextContents()
  for (const b of basis) {
    const m = b.match(/依據(太陽|月亮|水星|金星|火星)在(\S+?)座? (\d+°\d+′)(?:（第 (\d+) 宮）)?/)
    if (!m) continue
    const row = rows.find((r) => r.includes(m[1]))!
    expect(row, b).toContain(`${m[2]} ${m[3]}`)
    if (m[4]) expect(row, b).toContain(`第 ${m[4]} 宮`)
  }
  expect(basis.length).toBeGreaterThanOrEqual(12)
  for (const t of await page.getByTestId('ml-astro-item').locator('p:not([data-testid])').allTextContents()) expect(t.length).toBeGreaterThan(30)
})

test('星盤圖：12 星座、12 宮線、10 顆行星；行星刻度畫在實際黃經（誤差 ≤1°）', async ({ page }) => {
  await page.goto(`${BASE}${TPE}`)
  const wheel = page.getByTestId('ml-astro-wheel')
  await expect(wheel.getByTestId('ml-wheel-sign')).toHaveCount(12)
  await expect(wheel.getByTestId('ml-wheel-house')).toHaveCount(12)
  await expect(wheel.getByTestId('ml-wheel-planet')).toHaveCount(10)
  // 畫面角度：上升（第 1 宮線）在 180°，行星刻度角度 = 180 + (黃經 − 上升黃經)
  const r = await wheel.evaluate((svg) => {
    const ang = (l: Element) => Math.atan2(200 - Number(l.getAttribute('y2')), Number(l.getAttribute('x2')) - 200) * 180 / Math.PI
    const ascLine = svg.querySelector('[data-testid="ml-wheel-house"] line')!
    return {
      asc: ang(ascLine),
      planets: [...svg.querySelectorAll('[data-testid="ml-wheel-planet"]')].map((g) => ({ id: g.getAttribute('data-id')!, lon: Number(g.getAttribute('data-lon')), drawn: ang(g.querySelector('line')!) })),
    }
  })
  const wrap = (x: number) => Math.abs((((x % 360) + 540) % 360) - 180)
  expect(wrap(r.asc - 180)).toBeLessThan(0.01)
  const ascLon = Number(await wheel.getAttribute('data-asc'))
  for (const p of r.planets) expect(wrap(p.drawn - (180 + p.lon - ascLon)), p.id).toBeLessThanOrEqual(1)
})

// 1950～2025 每 3 天排一張，挑行星最擠（要推開最多）的 20 天；日期是掃出來的，不是誰的生日
const CROWDED = [
  '1962-02-04', // 七星同在水瓶
  '1955-08-17', '1957-10-23', '1962-02-05', '1967-09-04', '1968-08-26', '1974-10-15', '1978-11-02',
  '1981-10-26', '1982-11-14', '1987-12-21', '1990-01-24', '1990-12-17', '1992-02-01', '1994-01-12',
  '1995-12-24', '1997-02-07', '2000-05-04', '2010-03-16', '2011-05-01', '2021-01-14',
]
test('星盤圖：行星很擠的 21 張盤，符號連線條粗細算進去都不重疊，而且不靠字型', async ({ page }) => {
  test.setTimeout(120_000)
  expect(CROWDED).toHaveLength(21)
  for (const [i, d] of CROWDED.entries()) {
    await page.goto(`${BASE}?n=${i}#/astro?d=${d}&t=12:00&c=taipei`)
    await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'chart')
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const r = await page.getByTestId('ml-astro-wheel').evaluate((svg: SVGSVGElement) => {
        const scale = svg.getBoundingClientRect().width / 400
        return [...svg.querySelectorAll('[data-testid="ml-wheel-planet"]')].map((g) => {
          const glyph = g.querySelector('.ml-wheel-planet')!
          const line = glyph.querySelector<SVGPathElement>('path:not(.ml-wheel-halo)')!
          const half = parseFloat(getComputedStyle(line).strokeWidth) / 2
          const own = line.getBBox()
          const b = line.getBoundingClientRect()
          return {
            id: g.getAttribute('data-id')!, fonts: glyph.querySelectorAll('text').length,
            reach: Math.max(-own.x, -own.y, own.x + own.width, own.y + own.height) + half,
            l: b.left - half * scale, r: b.right + half * scale, t: b.top - half * scale, b: b.bottom + half * scale,
          }
        })
      })
      expect(r).toHaveLength(10)
      for (const a of r) {
        expect(a.fonts, a.id).toBe(0)
        expect(a.reach, `${a.id} 超出 16 見方`).toBeLessThanOrEqual(8.01)
        for (const b of r) if (a.id < b.id) expect(a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b, `${d} ${width} 寬：${a.id} 跟 ${b.id} 重疊`).toBe(false)
      }
    }
  }
})

test('星盤圖：七星擠在同一星座（1962-02-04）時行星符號不重疊', async ({ page }) => {
  await page.goto(`${BASE}#/astro?d=1962-02-04&t=12:00&c=taipei`)
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'chart')
  const boxes = await page.getByTestId('ml-astro-wheel').locator('.ml-wheel-planet').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))
  expect(boxes).toHaveLength(10)
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      const overlap = a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
      expect(overlap, `${i} 跟 ${j} 重疊`).toBe(false)
    }
  }
})

test('不知道出生時間：不顯示上升、宮位與落宮解說，說明有寫用中午排', async ({ page }) => {
  await page.goto(`${BASE}#/astro?d=1990-01-15&t=unknown&c=taipei`)
  await expect(page.getByTestId('ml-astro-asc')).toHaveCount(0)
  await expect(page.getByTestId('ml-astro-row-asc')).toHaveCount(0)
  await expect(page.getByTestId('ml-astro-sec-houses')).toHaveCount(0)
  await expect(page.getByTestId('ml-astro-wheel').getByTestId('ml-wheel-house')).toHaveCount(0)
  await expect(page.getByTestId('ml-astro-table')).not.toContainText('宮')
  await expect(page.getByTestId('ml-astro-houses')).toHaveCount(0)
  await expect(page.getByTestId('ml-astro-notime')).toContainText('用當天中午排')
})

test('不知道時間又剛好換星座那天（1990-03-21 春分）：太陽寫雙魚／牡羊、兩個星座的運勢都能點', async ({ page }) => {
  await page.goto(`${BASE}#/astro?d=1990-03-21&t=unknown&c=taipei`)
  await expect(page.getByTestId('ml-astro-big3')).toContainText('雙魚座或牡羊座')
  await expect(page.getByTestId('ml-astro-row-sun')).toContainText('雙魚或牡羊（看出生時間）')
  await expect(page.getByTestId('ml-astro-row-moon')).toContainText(/ \d+°～\d+°/)
  await expect(page.getByTestId('ml-astro-today')).toHaveCount(2)
})

test('運勢頁開著跨過台灣午夜：切回分頁就換成新的一天', async ({ page }) => {
  await page.clock.install({ time: Date.UTC(2026, 11, 1, 15, 50) }) // 台灣 12-01 23:50
  await page.goto(`${BASE}#/horoscope?sign=leo`)
  await expect(page.getByTestId('ml-horoscope')).toHaveAttribute('data-date', '2026-12-01')
  await page.clock.fastForward('20:00')
  await expect(page.getByTestId('ml-horoscope')).toHaveAttribute('data-date', '2026-12-02')
})

test('從表單輸入：填生日、時間、出生地 → 排盤；重新整理還在；刪除後回到表單', async ({ page }) => {
  await page.goto(`${BASE}#/astro`)
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'form')
  await expect(page.getByTestId('ml-make-chart')).toBeDisabled()
  await fillBirth(page, { date: '1975-07-01', clock: '12:00', gender: '女', city: 'taipei' })
  await page.getByTestId('ml-make-chart').click()
  await expect(page.getByTestId('ml-astro-asc')).toContainText('處女座')
  await page.reload()
  await expect(page.getByTestId('ml-astro-asc')).toContainText('處女座')
  await expect(page.getByTestId('ml-who')).toContainText('1975 年 7 月 1 日')
  await page.getByTestId('ml-clear-birth').click()
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'form')
  await page.reload()
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'form')
})

test('22 個縣市都選得到', async ({ page }) => {
  await page.goto(`${BASE}#/astro`)
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'form')
  const tw = await page.locator('[data-testid="ml-birth-city"] optgroup[label="台灣"] option').allTextContents()
  expect(tw).toHaveLength(22)
  for (const n of ['臺北市', '新北市', '桃園市', '臺中市', '臺南市', '高雄市', '金門縣', '連江縣', '澎湖縣']) expect(tw).toContain(n)
})

// 台灣 2026-12-01 12:00
const NOON_1201 = Date.UTC(2026, 11, 1, 4, 0, 0)

test('每日運勢：12 星座都有主題；同一天重開一樣；隔天 12 個星座主題全部換了', async ({ page }) => {
  await page.clock.setFixedTime(NOON_1201)
  await page.goto(`${BASE}#/horoscope?sign=leo`)
  await expect(page.getByTestId('ml-horo-title')).toHaveText('獅子座・今天')
  const first: string[] = []
  for (const s of ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces']) {
    await page.getByTestId(`ml-horo-pick-${s}`).click()
    await expect(page.getByTestId('ml-horoscope')).toHaveAttribute('data-sign', s)
    const theme = (await page.getByTestId('ml-horo-theme').textContent())!
    expect(theme.length).toBeGreaterThan(0)
    await expect(page.getByTestId('ml-horo-text')).not.toBeEmpty()
    first.push(theme)
  }
  // 12-01 中午月亮在處女座（astro-seek 星曆 12-01 00:00 UT 處女 5°34′）→ 獅子座看是第 2 宮
  await page.getByTestId('ml-horo-pick-leo').click()
  await expect(page.getByTestId('ml-horo-basis')).toContainText('月亮在處女座')
  await expect(page.getByTestId('ml-horo-basis')).toContainText('第 2 宮')
  await expect(page.getByTestId('ml-horo-basis')).toContainText('0～10°（剛進入）')
  const leo = await page.getByTestId('ml-horo-text').textContent()
  await page.reload()
  await expect(page.getByTestId('ml-horo-text')).toHaveText(leo!)

  await page.clock.setFixedTime(NOON_1201 + 86400_000)
  await page.reload()
  const later: string[] = []
  for (const s of ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces']) {
    await page.getByTestId(`ml-horo-pick-${s}`).click()
    later.push((await page.getByTestId('ml-horo-theme').textContent())!)
  }
  later.forEach((t, i) => expect(t, `第 ${i + 1} 個星座`).not.toBe(first[i]))
})

test('運勢頁：整頁背景人物跟著選的星座換；電腦、平板 6 個一排兩排，手機 4 個一排', async ({ page }) => {
  await page.goto(`${BASE}#/horoscope?sign=pisces`)
  await expect(page.getByTestId('ml-horo-figure')).toHaveAttribute('src', '/mingli/zodiac/full/pisces.webp')
  await page.getByTestId('ml-horo-pick-leo').click()
  await expect(page.getByTestId('ml-horo-figure')).toHaveAttribute('src', '/mingli/zodiac/full/leo.webp')
  // 換圖後要一點時間才載完，等到載完再往下；載不到就會等到逾時失敗
  await expect.poll(() => page.getByTestId('ml-horo-figure').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
  const rows = async () => new Set(await page.locator('[data-testid^="ml-horo-pick-"]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))).size
  expect(await rows()).toBe(3)
  for (const w of [820, 1440]) {
    await page.setViewportSize({ width: w, height: 960 })
    expect(await rows(), `${w} 寬`).toBe(2)
  }
  // 人物鋪滿整個畫面、在內容後面：畫面正中央點下去是網站內容，不是人物
  const vp = page.viewportSize()!
  const fig = await page.locator('.ml-horo-hero').boundingBox()
  expect(fig!.width).toBe(vp.width)
  expect(fig!.height).toBe(vp.height)
  expect(await page.evaluate(([x, y]) => !document.elementFromPoint(x, y)!.closest('.ml-horo-hero'), [vp.width / 2, vp.height / 2])).toBe(true)
  // 離開運勢頁，人物要跟著拿掉
  await page.goto(`${BASE}#/`)
  await expect(page.locator('.ml-horo-hero')).toHaveCount(0)
})

test('首頁：星座頭像點了到該星座今日運勢、本命星盤卡到星盤頁、不再寫「下一版」', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto(BASE)
  await page.getByTestId('ml-side-star').click()
  await expect(page.getByTestId('ml-home')).not.toContainText('下一版')
  await page.getByTestId('ml-home-zodiac-scorpio').click()
  await expect(page.getByTestId('ml-horoscope')).toHaveAttribute('data-sign', 'scorpio')
  await page.goto(BASE)
  await page.getByTestId('ml-go-astro').click()
  await expect(page.getByTestId('ml-astro')).toBeVisible()
})

for (const size of SIZES) {
  test(`版面：${size.name} ${size.width} 寬星盤頁、運勢頁沒有橫向捲動、字沒被切、對比 ≥4.5`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    for (const url of [`#/astro`, TPE, `#/horoscope?sign=pisces`]) {
      await page.goto(`${BASE}${url}`)
      await expect(page.locator('[data-testid="ml-astro"], [data-testid="ml-horoscope"]')).toBeVisible()
      expect(await checkLayout(page), url).toEqual([])
      expect(await checkContrast(page, '.ml-v, .ml-horo'), url).toEqual([])
    }
  })
}
