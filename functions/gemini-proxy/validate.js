import { findAbsolute } from './safety.js';
import { chartIssues, isSoftIssue } from './consistency.js';
import { FOLLOWUP_ACTIONS, FOLLOWUP_FOCUSES } from './prompt.js';
// 請求與回應的格式檢查（純函式）
// combo＝梅花＋塔羅合併解讀（同一題各算一次，facts 裡各放一份）
export const KINDS = ['tarot', 'meihua', 'ziwei', 'bazi', 'combo'];
export const TONES = ['吉', '平', '凶'];
// 紫微想看哪一段時間（本命＝一生）
export const FOCUSES = ['natal', 'decadal', 'yearly', 'monthly', 'daily'];
export const MAX_QUESTION = 200;
export const MAX_FACTS = 8000;
export const MAX_HISTORY = 8;
export const MAX_HISTORY_A = 600;
// 使用者補充的近況（選填）
export const MAX_CONTEXT = 300;

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;

// 回傳錯誤訊息，沒問題回 null
export function validateRequest(body) {
  if (!isObj(body)) return 'Invalid body';
  if (!KINDS.includes(body.kind)) return 'Invalid kind';
  if (!TONES.includes(body.tone)) return 'Invalid tone';
  const q = body.question ?? '';
  if (typeof q !== 'string' || [...q].length > MAX_QUESTION) return 'Invalid question';
  if (body.kind !== 'ziwei' && q.trim() === '') return 'Missing question';
  if (body.focus !== undefined && (body.kind !== 'ziwei' || !FOCUSES.includes(body.focus))) return 'Invalid focus';
  if (!isObj(body.facts)) return 'Invalid facts';
  if (JSON.stringify(body.facts).length > MAX_FACTS) return 'Facts too long';
  if (body.kind === 'combo' && (!isObj(body.facts.meihua) || !isObj(body.facts.tarot))) return 'Invalid facts';
  if (body.context !== undefined && (typeof body.context !== 'string' || [...body.context].length > MAX_CONTEXT)) return 'Invalid context';
  if (body.mode !== undefined) {
    if (body.mode !== 'followup') return 'Invalid mode';
    // 合併解讀沒有追問
    if (body.kind === 'combo') return 'Invalid mode';
    if (!nonEmpty(q)) return 'Missing question';
    const h = body.history;
    if (!Array.isArray(h) || h.length < 1 || h.length > MAX_HISTORY) return 'Invalid history';
    for (const item of h) {
      if (!isObj(item) || typeof item.q !== 'string' || typeof item.a !== 'string') return 'Invalid history';
      if ([...item.q].length > MAX_QUESTION || [...item.a].length > MAX_HISTORY_A) return 'Invalid history';
    }
  }
  return null;
}

// YYYY-MM-DD 且是真的日期
export function isIsoDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// 檢查 Claude 的回傳：通過回 { reading }，不過回 { problem }（哪一條沒過，只給日誌用）；盤面對不上時多帶 issues，給重寫時用；
// 只有強弱問題時再帶 spare（整理好的解讀）：重寫也沒過就用它，不讓猜錯的規則丟掉整份解讀
// allowedCards：這次請求選出的知識卡；每段 cards 只能引用其中的 id
// kind 是 combo 時，basis 要分得出哪條來自梅花、哪條來自塔羅，兩邊都要用到
// facts：這次的盤面；有帶就做盤面核對（解讀寫的位置要跟盤一致）
export function checkReading(out, tone, allowedCards = [], kind, facts) {
  const byId = new Map(allowedCards.map((c) => [c.id, c]));
  const fail = (problem, issues) => ({ reading: null, problem, ...(issues && { issues }) });
  if (!isObj(out)) return fail('not_json');
  if (!nonEmpty(out.verdict)) return fail('verdict');
  if (out.tone !== tone) return fail('tone');
  if (!Array.isArray(out.paragraphs) || out.paragraphs.length === 0) return fail('paragraphs');
  const paragraphs = [];
  for (const p of out.paragraphs) {
    if (!isObj(p) || !nonEmpty(p.title) || !nonEmpty(p.text)) return fail('paragraph_text');
    if (!Array.isArray(p.basis) || p.basis.length === 0 || !p.basis.every(nonEmpty)) return fail('basis');
    if (!Array.isArray(p.cards) || p.cards.length === 0 || !p.cards.every((id) => nonEmpty(id) && byId.has(id))) return fail('cards');
    const cards = [...new Set(p.cards)].map((id) => {
      const c = byId.get(id);
      return { id: c.id, title: c.title, source: c.source };
    });
    paragraphs.push({ title: p.title, text: p.text, basis: p.basis, cards });
  }
  if (kind === 'combo') {
    const basis = paragraphs.flatMap((p) => p.basis);
    if (!basis.some((b) => b.startsWith('梅花')) || !basis.some((b) => b.startsWith('塔羅'))) return fail('combo_basis');
  }
  const pr = out.prediction;
  if (!isObj(pr) || !nonEmpty(pr.claim)) return fail('prediction');
  if (!isIsoDate(pr.dueDate)) return fail('due_date');
  // 絕對化字眼（一定、保證…）視同格式不過
  // advice 選填：沒有或空的就不帶；有就跟其他文字一起檢查
  const advice = nonEmpty(out.advice) ? out.advice.trim() : null;
  const allText = [out.verdict, ...(advice ? [advice] : []), pr.claim, ...paragraphs.flatMap((p) => [p.title, p.text, ...p.basis])].join('\n');
  if (findAbsolute(allText).length > 0) return fail('absolute');
  const issues = facts === undefined ? [] : chartIssues(kind, facts, allText);
  const reading = {
    verdict: out.verdict,
    tone: out.tone,
    ...(advice ? { advice } : {}),
    paragraphs,
    prediction: { claim: pr.claim, dueDate: pr.dueDate },
  };
  if (issues.length > 0) return { ...fail('chart', issues), ...(issues.every(isSoftIssue) && { spare: reading }) };
  return { reading, problem: null };
}

// 通過回傳整理過的物件，不過回 null
export function validateReading(out, tone, allowedCards = [], kind) {
  return checkReading(out, tone, allowedCards, kind).reading;
}

// 檢查追問的回傳：通過回 { followup }，不過回 { problem }
// allowedCards：這次請求選出的知識卡；cards 只能引用其中的 id。換時間重排（recompute）只有紫微有
export function checkFollowup(out, allowedCards = [], kind = 'ziwei', facts) {
  const byId = new Map(allowedCards.map((c) => [c.id, c]));
  const fail = (problem, issues) => ({ followup: null, problem, ...(issues && { issues }) });
  if (!isObj(out)) return fail('not_json');
  if (!FOLLOWUP_ACTIONS.includes(out.action)) return fail('action');
  if (out.action === 'recompute' && kind !== 'ziwei') return fail('action');
  if (!nonEmpty(out.text)) return fail('text');
  const basis = Array.isArray(out.basis) ? out.basis : [];
  let followup;
  if (out.action === 'answer' || out.action === 'cards') {
    if (basis.length < 1 || basis.length > 3 || !basis.every(nonEmpty)) return fail('basis');
    const ids = Array.isArray(out.cards) ? out.cards : [];
    if (ids.length < 1 || ids.length > 3 || !ids.every((id) => nonEmpty(id) && byId.has(id))) return fail('cards');
    const cards = [...new Set(ids)].map((id) => {
      const c = byId.get(id);
      return { id: c.id, title: c.title, source: c.source };
    });
    followup = { action: out.action, text: out.text, basis, cards };
  } else if (out.action === 'recompute') {
    if (!FOLLOWUP_FOCUSES.includes(out.targetFocus)) return fail('target_focus');
    if (!isIsoDate(out.targetDate) || out.targetDate < '1900-01-01' || out.targetDate > '2100-12-31') return fail('target_date');
    followup = { action: 'recompute', text: out.text, target: { focus: out.targetFocus, date: out.targetDate } };
  } else {
    followup = { action: 'refuse', text: out.text };
  }
  // 絕對化字眼視同格式不過
  const followText = [out.text, ...basis.filter((b) => typeof b === 'string')].join('\n');
  if (findAbsolute(followText).length > 0) return fail('absolute');
  const issues = facts === undefined ? [] : chartIssues(kind, facts, followText);
  if (issues.length > 0) return { ...fail('chart', issues), ...(issues.every(isSoftIssue) && { spare: followup }) };
  return { followup, problem: null };
}
