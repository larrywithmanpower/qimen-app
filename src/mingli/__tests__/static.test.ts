import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// 命理 App 原始碼靜態檢查：色碼只准寫在 tokens.css、class 全部帶 ml- 前綴（防撞名）
const ROOT = join(__dirname, '..');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === '__tests__' ? [] : walk(p);
    return /\.(css|tsx?|glsl)$/.test(f) ? [p] : [];
  });
}

const files = walk(ROOT);
const rel = (p: string) => relative(ROOT, p);

describe('色碼只寫在 tokens.css', () => {
  it('其他檔案沒有 #hex、rgb()、hsl()', () => {
    const hits: string[] = [];
    for (const f of files) {
      if (rel(f) === join('styles', 'tokens.css')) continue;
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, '');
        if (/#[0-9a-fA-F]{3,8}\b(?![\w-])/.test(code) && !/&#\d+;|href="#|url\(#|'#\/|"#\/|`#\/|#\//.test(code)) {
          hits.push(`${rel(f)}:${i + 1} ${line.trim()}`);
        }
        if (/\b(rgba?|hsla?)\(/.test(code)) hits.push(`${rel(f)}:${i + 1} ${line.trim()}`);
      });
    }
    expect(hits).toEqual([]);
  });
});

describe('class 名稱帶 ml- 前綴', () => {
  it('CSS 選擇器裡的 class 都以 ml- 開頭', () => {
    const bad: string[] = [];
    for (const f of files.filter(f => f.endsWith('.css'))) {
      // 去掉註解與宣告區塊，只留選擇器
      const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const selectors = src.replace(/\{[^{}]*\}/g, '\n').replace(/@[^{\n]*\{/g, '\n');
      for (const m of selectors.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
        if (!m[1].startsWith('ml-')) bad.push(`${rel(f)} .${m[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('同一個 class 只在一個 CSS 檔裡定義（防不同元件撞名）', () => {
    // 選擇器最前面那個 class 才是「定義」；`.頁面 .共用元件` 是頁面在自己範圍內調整，不會影響別頁，不算撞名。
    // .ml-app、.ml-v 是全站外框，略過它看下一個；沒有下一個就不檢查
    const FRAME = new Set(['ml-app', 'ml-v'])
    const owner = new Map<string, Set<string>>()
    for (const f of files.filter(f => f.endsWith('.css'))) {
      const selectors = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '\n').replace(/@[^{\n]*\{/g, '\n')
      for (const one of selectors.replace(/\([^()]*\)/g, '').replace(/\([^()]*\)/g, '').split(/[\n,]/)) {
        const lead = [...one.matchAll(/\.(ml-[\w-]+)/g)].map((m) => m[1]).find((c) => !FRAME.has(c))
        if (!lead) continue
        if (!owner.has(lead)) owner.set(lead, new Set())
        owner.get(lead)!.add(rel(f))
      }
    }
    const dup = [...owner].filter(([, fs]) => fs.size > 1).map(([c, fs]) => `${c}: ${[...fs].join(', ')}`)
    expect(dup).toEqual([])
  })

  it('TSX／TS 裡的 className 都以 ml- 開頭', () => {
    const bad: string[] = [];
    for (const f of files.filter(f => /\.tsx?$/.test(f))) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/class(?:Name)?=["']([^"'{}$]+)["']/g)) {
        for (const c of m[1].split(/\s+/).filter(Boolean)) {
          if (!c.startsWith('ml-')) bad.push(`${rel(f)} ${c}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('effect 不可有回傳值', () => {
  it('useEffect／useLayoutEffect 的箭頭函式都有大括號', () => {
    const bad: string[] = [];
    for (const f of files.filter(f => /\.tsx?$/.test(f))) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/use(?:Layout|Insertion)?Effect\(\s*(?:async\s*)?\([^)]*\)\s*=>(?!\s*\{)/g)) {
        bad.push(`${rel(f)}:${src.slice(0, m.index).split('\n').length}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
