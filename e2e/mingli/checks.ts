import { test as base, expect } from 'playwright/test';
import type { Page } from 'playwright/test';

// 所有命理畫面測試共用：頁面 console 出現 error 或 pageerror 就判失敗
// 個別測試預期會出現的 error（例如故意回 429 時瀏覽器自己印的載入失敗）用 consoleAllow 放行
export const test = base.extend<{ consoleAllow: RegExp[]; consoleGuard: void }>({
  consoleAllow: [[], { option: true }],
  consoleGuard: [async ({ page, consoleAllow }, use) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error' && !consoleAllow.some(r => r.test(m.text()))) errors.push(m.text()); });
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    await use();
    expect(errors, '頁面 console 不可有 error').toEqual([]);
  }, { auto: true }],
});
export { expect };

// 命理 App 畫面共用檢查：橫向捲動、文字重疊／裁切、點擊區大小、安全區域

export const BASE = '/';

/** 塔羅、梅花頁不再偷補範例問題：直接開網址會是輸入框，測試先用這個 helper 填問題（Enter 確定） */
export const DEFAULT_QUESTION = '這週提的企劃會不會過？';
export async function askQuestion(page: Page, question = DEFAULT_QUESTION) {
  const input = page.getByTestId('ml-question-input');
  await input.fill(question);
  await input.press('Enter');
  await expect(input).toHaveCount(0);
}

export const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'tablet-land', width: 1180, height: 820 },
  { name: 'desktop', width: 1440, height: 960 },
] as const;

/** 測試用安全區域高度（模擬 iPhone 底部橫條） */
export const SAFE_BOTTOM = 34;

/** 頁面載入前注入：關掉入場動畫等待、模擬安全區域 */
export async function prepare(page: Page) {
  // 文件剛建立時 documentElement 還不存在，等 DOM 就緒再設
  await page.addInitScript((safe) => {
    const set = () => document.documentElement.style.setProperty('--ml-safe-bottom', `${safe}px`);
    if (document.documentElement) set();
    else document.addEventListener('DOMContentLoaded', set, { once: true });
  }, SAFE_BOTTOM);
}

export type LayoutIssue = { kind: string; detail: string };

/**
 * 在頁面內跑版面檢查。裝飾層（aria-hidden）不檢查。
 * - 橫向捲動：document scrollWidth ≤ clientWidth
 * - 文字重疊：可見文字元素外框兩兩不相交（父子關係除外）
 * - 文字裁切：文字元素在視窗左右範圍內；有 overflow 的容器 scrollWidth ≤ clientWidth
 * - 點擊區：button、a、input、[role=button] ≥ 44×44
 * - 安全區域：fixed／sticky 貼底的可點元素下緣 ≤ 視窗高 − 安全區域
 */
export async function checkLayout(page: Page): Promise<LayoutIssue[]> {
  return page.evaluate((safe) => {
    const issues: { kind: string; detail: string }[] = [];
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const label = (el: Element) => {
      const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
      const cls = typeof el.className === 'string' ? el.className.split(' ')[0] : '';
      return `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>${t}`;
    };
    const decorative = (el: Element) => !!el.closest('[aria-hidden="true"]');
    const visible = (el: Element) => {
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
      // 收合的 <details> 裡面看不到，但新版 Chrome 仍量得到外框，要另外排除
      if (!el.checkVisibility()) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    if (document.documentElement.scrollWidth > vw) {
      issues.push({ kind: '橫向捲動', detail: `scrollWidth ${document.documentElement.scrollWidth} > ${vw}` });
    }

    const inScroller = (el: Element) => {
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const o = getComputedStyle(n).overflowX;
        if ((o === 'auto' || o === 'scroll') && n.scrollWidth > n.clientWidth) {
          const b = n.getBoundingClientRect();
          return b.left >= -1 && b.right <= vw + 1;
        }
      }
      return false;
    };

    const pinned = (el: Element) => {
      for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
        const p = getComputedStyle(n).position;
        if (p === 'fixed' || p === 'sticky') return true;
      }
      return false;
    };

    // 內容文字：直接含文字節點的元素
    const texts: { el: Element; r: DOMRect; lines: { l: number; t: number; r: number; b: number }[]; pin: boolean }[] = [];
    document.querySelectorAll('body *').forEach(el => {
      if (decorative(el) || !visible(el)) return;
      if (el.closest('svg')) return; // 牌面與卦象圖形內的字由圖形自己排
      const own = [...el.childNodes].some(n => n.nodeType === 3 && (n.textContent || '').trim());
      if (!own) return;
      // 用 Range 量文字本身的外框，避免把 block 元素的空白寬度算進去
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
      if (!rects.length) return;
      const r = new DOMRect(
        Math.min(...rects.map(x => x.left)), Math.min(...rects.map(x => x.top)),
        Math.max(...rects.map(x => x.right)) - Math.min(...rects.map(x => x.left)),
        Math.max(...rects.map(x => x.bottom)) - Math.min(...rects.map(x => x.top)),
      );
      // 比重疊用一行一行的框：同一段裡「標籤＋內文」換行時整塊外框會包住標籤，字其實沒疊
      // 字型外框比看得到的字高（思源宋體約 1.45 倍），上下各縮到一個字高
      const px = parseFloat(getComputedStyle(el).fontSize);
      const lines = rects.map(x => {
        const pad = Math.max(0, (x.height - px) / 2);
        return { l: x.left, t: x.top + pad, r: x.right, b: x.bottom - pad };
      });
      texts.push({ el, r, lines, pin: pinned(el) });
      // 跑馬燈字卡本來就會從畫面兩側進出，不算超出；左右滑動區塊（overflow-x: auto）裡的字也滑得到
      if (!inScroller(el) && (r.left < -1 || r.right > vw + 1) && !el.closest('[data-ml-marquee]')) issues.push({ kind: '文字超出畫面', detail: label(el) });
    });
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i], b = texts[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        // 固定列底下本來就會有內容捲過，不算重疊；捲到底的遮擋另外檢查
        if (a.pin !== b.pin) continue;
        // 滑出面板、日期選擇器蓋在內容上面，不算重疊；各自裡面的字還是互相比
        const layer = (x: Element) => x.closest('dialog, [data-testid="ml-dp-panel"]');
        if (layer(a.el) !== layer(b.el)) continue;
        const hit = a.lines.some(p => b.lines.some(q => Math.min(p.r, q.r) - Math.max(p.l, q.l) > 2 && Math.min(p.b, q.b) - Math.max(p.t, q.t) > 2));
        if (hit) issues.push({ kind: '文字重疊', detail: `${label(a.el)} ↔ ${label(b.el)}` });
      }
    }

    // 容器裁切：設了 overflow hidden 且內容比框寬
    document.querySelectorAll('body *').forEach(el => {
      if (decorative(el) || !visible(el) || el.closest('svg')) return;
      const s = getComputedStyle(el);
      // hidden 與 clip 都會把超出的字藏掉，兩種都要檢查；跑馬燈本來就從兩側進出，不算
      const clips = (v: string) => v === 'hidden' || v === 'clip';
      if (!clips(s.overflowX) && !clips(s.overflow)) return;
      if (el.closest('[data-ml-marquee]')) return;
      if (!(el.textContent || '').trim()) return;
      if (el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== 'ellipsis') {
        issues.push({ kind: '文字被裁', detail: `${label(el)} ${el.scrollWidth}>${el.clientWidth}` });
      }
    });

    // 點擊區
    document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [role="tab"]').forEach(el => {
      if (decorative(el) || !visible(el)) return;
      const r = el.getBoundingClientRect();
      if (r.width < 44 - 0.5 || r.height < 44 - 0.5) {
        issues.push({ kind: '點擊區太小', detail: `${label(el)} ${Math.round(r.width)}×${Math.round(r.height)}` });
      }
      // 貼底元素不可被安全區域蓋住
      let n: Element | null = el;
      while (n && n !== document.body) {
        const cs = getComputedStyle(n);
        const pos = cs.position;
        // sticky 只有設了 bottom 才算貼底（只左右黏住的不算）
        if (pos === 'fixed' || (pos === 'sticky' && cs.bottom !== 'auto')) {
          if (r.bottom > vh - safe + 0.5 && r.top < vh) {
            issues.push({ kind: '被安全區域蓋住', detail: `${label(el)} bottom ${Math.round(r.bottom)} > ${vh - safe}` });
          }
          break;
        }
        n = n.parentElement;
      }
    });
    // 捲到底：最後一段內容的下緣要在底部固定列上方
    const bars = [...document.querySelectorAll('body *')].filter(el => {
      if (decorative(el) || !visible(el) || getComputedStyle(el).position !== 'fixed') return false;
      const r = el.getBoundingClientRect();
      return r.bottom >= vh - 1 && r.width >= vw * 0.5 && r.height < vh / 3;
    });
    if (bars.length) {
      const barTop = Math.min(...bars.map(b => b.getBoundingClientRect().top));
      const y0 = window.scrollY;
      window.scrollTo(0, document.documentElement.scrollHeight);
      const flowBottom = Math.max(0, ...texts.filter(t => !t.pin).map(t => {
        const range = document.createRange();
        range.selectNodeContents(t.el);
        return Math.max(...[...range.getClientRects()].map(x => x.bottom));
      }));
      window.scrollTo(0, y0);
      if (flowBottom > barTop + 1) issues.push({ kind: '捲到底仍被底部列蓋住', detail: `內容下緣 ${Math.round(flowBottom)} > 底部列上緣 ${Math.round(barTop)}` });
    }
    return issues;
  }, SAFE_BOTTOM);
}

export type BirthInput = { date?: string; clock?: string; hour?: number; unknown?: boolean; gender?: '男' | '女'; city?: string; lunar?: { y: number; m: number; d: number; leap?: boolean } };

/** 填生日頁：只填有給的欄位，不按送出 */
export async function fillBirth(page: Page, b: BirthInput) {
  if (b.lunar) await page.getByTestId('ml-birth-cal-lunar').click();
  const [y, m, d] = b.lunar ? [b.lunar.y, b.lunar.m, b.lunar.d] : b.date ? b.date.split('-').map(Number) : [];
  if (y) {
    await page.getByTestId('ml-birth-y').selectOption(String(y));
    await page.getByTestId('ml-birth-m').selectOption(String(m));
    if (b.lunar?.leap) await page.getByTestId('ml-birth-leap').check();
    await page.getByTestId('ml-birth-d').selectOption(String(d));
  }
  if (b.clock) {
    await page.getByTestId('ml-birth-mode-clock').click();
    await page.getByTestId('ml-birth-clock').fill(b.clock);
  }
  if (b.hour !== undefined) {
    await page.getByTestId('ml-birth-mode-hour').click();
    await page.getByTestId(`ml-time-${b.hour}`).click();
  }
  if (b.unknown) await page.getByTestId('ml-birth-mode-unknown').click();
  if (b.gender) await page.getByTestId(`ml-gender-${b.gender}`).click();
  if (b.city) await page.getByTestId('ml-birth-city').selectOption(b.city);
}

/** 用日期選擇器的 UI 點出 YYYY-MM-DD（欄位 → 年 → 月 → 日） */
export async function pickDate(page: Page, iso: string, fieldTestId = 'ml-query-date') {
  const [y, m, d] = iso.split('-').map(Number);
  await page.getByTestId(fieldTestId).click();
  const panel = page.getByTestId('ml-dp-panel');
  await panel.waitFor();
  // 在月／日畫面先回到年畫面
  const yearBtn = page.getByTestId('ml-dp-year');
  if (await yearBtn.count()) await yearBtn.click();
  // 翻到含該年的頁
  const cell = page.getByTestId(`ml-dp-y-${y}`);
  for (let i = 0; i < 20 && !(await cell.count()); i++) {
    const start = Number(((await page.getByTestId('ml-dp-title').textContent()) || '').match(/\d+/)![0]);
    await page.getByTestId(y < start ? 'ml-dp-prev' : 'ml-dp-next').click();
  }
  await cell.click();
  await page.getByTestId(`ml-dp-m-${m}`).click();
  await page.getByTestId(`ml-dp-d-${d}`).click();
  await panel.waitFor({ state: 'hidden' });
}

/**
 * 文字對比：roots 裡每段字的顏色對「實際疊出來的底色」要 ≥ 4.5（大字 ≥ 3）
 * 底色從字往上找，半透明的一層層疊，直到不透明為止
 */
export async function checkContrast(page: Page, roots: string): Promise<string[]> {
  return page.evaluate((roots) => {
    const parse = (c: string) => {
      const m = c.match(/rgba?\(([^)]+)\)/)
      if (!m) return [0, 0, 0, 0]
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number)
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]
    }
    const bgOf = (el: Element) => {
      const layers: number[][] = []
      for (let n: Element | null = el; n; n = n.parentElement) {
        const c = parse(getComputedStyle(n).backgroundColor)
        if (c[3] > 0) layers.push(c)
        if (c[3] >= 1) break
      }
      let out = [255, 255, 255]
      for (const [r, g, b, a] of layers.reverse()) out = [r * a + out[0] * (1 - a), g * a + out[1] * (1 - a), b * a + out[2] * (1 - a)]
      return out
    }
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => v / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const bad: string[] = []
    document.querySelectorAll(roots).forEach((root) => {
      [root, ...root.querySelectorAll('*')].forEach((el) => {
        if (el.closest('[aria-hidden="true"]')) return
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent || '').trim())
        if (!own) return
        const s = getComputedStyle(el)
        if (s.visibility === 'hidden' || s.display === 'none') return
        const fg = parse(s.color)
        const bg = bgOf(el)
        const mix = [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]))
        const [x, y] = [lum(mix), lum(bg)].sort((a, b) => b - a)
        const ratio = (x + 0.05) / (y + 0.05)
        const px = parseFloat(s.fontSize)
        const big = px >= 24 || (px >= 18.66 && Number(s.fontWeight) >= 700)
        if (ratio < (big ? 3 : 4.5)) bad.push(`${(el.textContent || '').trim().slice(0, 16)} 對比 ${ratio.toFixed(2)}`)
      })
    })
    return bad
  }, roots)
}

/**
 * 等畫面上的顏色變化都結束再量。減少動態時樣式把所有變化縮成 0.01ms，不是 0：
 * 按鈕底色先換、裡面的字晚一兩格畫面才換，太早量會量到「新底色配舊字色」
 * 要連續兩格都沒有在跑的才算數（子元素的變化是父元素換完才開始的）
 */
export async function settled(page: Page) {
  await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    for (let quiet = 0; quiet < 2;) {
      await frame()
      quiet = document.getAnimations().some((a) => a.playState === 'running') ? 0 : quiet + 1
    }
  })
}

/** 字級：roots 裡看得到的字都要 ≥ min px（圖形裡的字與裝飾層不算；輸入框的字也要算） */
export async function checkFont(page: Page, roots: string, min = 15): Promise<string[]> {
  return page.evaluate(([roots, min]) => {
    const bad = new Set<string>()
    document.querySelectorAll(roots as string).forEach((root) => {
      [root, ...root.querySelectorAll('*')].forEach((el) => {
        if (el.closest('[aria-hidden="true"], svg, option') || !el.checkVisibility()) return
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent || '').trim())
        if (!own && !el.matches('input:not([type=checkbox]):not([type=radio]), select, textarea')) return
        const px = parseFloat(getComputedStyle(el).fontSize)
        if (px < (min as number) - 0.01) bad.add(`${(el.textContent || el.tagName).trim().slice(0, 16)}（${typeof el.className === 'string' ? el.className : ''}）${px}px`)
      })
    })
    return [...bad]
  }, [roots, min] as const)
}

/** 直接把資料寫進網站的 IndexedDB（idb-keyval 預設資料庫）；要先開過首頁，資料庫才存在 */
export async function putStored(page: Page, data: Record<string, unknown>) {
  await page.evaluate((entries) => new Promise<void>((done, fail) => {
    const req = indexedDB.open('keyval-store');
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('keyval', 'readwrite');
      for (const [k, v] of Object.entries(entries)) tx.objectStore('keyval').put(v, k);
      tx.oncomplete = () => { db.close(); done(); };
      tx.onerror = () => { db.close(); fail(tx.error); };
    };
  }), data);
}
export const getStored = (page: Page, key: string) => page.evaluate((k) => new Promise<unknown>((done, fail) => {
  const req = indexedDB.open('keyval-store');
  req.onerror = () => fail(req.error);
  req.onsuccess = () => {
    const db = req.result;
    const get = db.transaction('keyval').objectStore('keyval').get(k);
    get.onsuccess = () => { db.close(); done(get.result ?? null); };
    get.onerror = () => { db.close(); fail(get.error); };
  };
}), key);

/** 讓寫入或刪除某類 key 的 transaction 在 hold(true) 期間一直不結束；held() 是卡住過幾筆 */
export async function holdWrites(page: Page, prefix: string) {
  await page.addInitScript((p) => {
    const w = window as unknown as { __hold: boolean; __held: number }
    w.__hold = false
    w.__held = 0
    for (const name of ['put', 'delete'] as const) {
      const real = IDBObjectStore.prototype[name] as (...a: unknown[]) => IDBRequest
      IDBObjectStore.prototype[name] = function (this: IDBObjectStore, ...a: unknown[]) {
        const r = real.apply(this, a)
        if (w.__hold && String(name === 'put' ? a[1] : a[0]).startsWith(p)) {
          w.__held++
          const wait = () => { if (w.__hold) this.get('x').onsuccess = wait }
          wait()
        }
        return r
      } as never
    }
  }, prefix)
  return {
    hold: (on: boolean) => page.evaluate((v) => { (window as unknown as { __hold: boolean }).__hold = v }, on),
    held: () => page.evaluate(() => (window as unknown as { __held: number }).__held),
  }
}
/** 看「畫面拿掉某個東西」的那一刻，寫進資料庫的動作是不是都做完了（沒做完就重新整理，清掉的東西會跑回來）。在 goto 之前呼叫 */
export async function watchWrites(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __pending: number; __early: number | null; __watchGone: (id: string) => void }
    w.__pending = 0
    const open = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (...a: Parameters<typeof open>) {
      const tx = open.apply(this, a)
      if (a[1] === 'readwrite') { w.__pending++; tx.addEventListener('complete', () => { w.__pending-- }) }
      return tx
    }
    w.__watchGone = (id) => {
      w.__early = null
      const o = new MutationObserver(() => {
        if (document.querySelector(`[data-testid="${id}"]`)) return
        w.__early = w.__pending
        o.disconnect()
      })
      o.observe(document.body, { childList: true, subtree: true })
    }
  })
}
/** 按下去之前先盯著 testId，按完回傳它消失那一刻還沒寫完的筆數（應該是 0） */
export async function pendingWhenGone(page: Page, testId: string, act: () => Promise<unknown>) {
  await page.evaluate((id) => (window as unknown as { __watchGone: (id: string) => void }).__watchGone(id), testId)
  await act()
  const read = () => page.evaluate(() => (window as unknown as { __early: number | null }).__early)
  await expect.poll(read).not.toBeNull()
  return read()
}

// 讓指定開頭的 key 存不進去、刪不掉（跟空間滿了一樣，整個 transaction 取消）：回傳的函式設定接下來要失敗幾次
export async function failWrites(page: Page, prefix: string) {
  await page.addInitScript((p) => {
    const w = window as unknown as { __fail: number }
    w.__fail = 0
    for (const name of ['put', 'delete'] as const) {
      const real = IDBObjectStore.prototype[name] as (...a: unknown[]) => IDBRequest
      IDBObjectStore.prototype[name] = function (this: IDBObjectStore, ...a: unknown[]) {
        const r = real.apply(this, a)
        if (w.__fail > 0 && String(name === 'put' ? a[1] : a[0]).startsWith(p)) { w.__fail--; this.transaction.abort() }
        return r
      } as never
    }
  }, prefix)
  return (times: number) => page.evaluate((n) => { (window as unknown as { __fail: number }).__fail = n }, times)
}

// 整個裝置（所有分頁）從一開始就寫不進刪除記號
export const neverMarks = (page: Page) => page.context().addInitScript(() => {
  const real = IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) {
    const r = real.call(this, v, k)
    if (k === 'ml-bazi-wiped') this.transaction.abort()
    return r
  }
})
