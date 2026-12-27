// 八字的 AI 解讀與追問只存在這台裝置的 IndexedDB，不送任何網路請求
// 一份＝同一份生辰、主題、大運、年份、補充近況。近況原文不存，key 只放它的雜湊
import { delMany, getMany, keys, set } from 'idb-keyval'
import type { AiReading, ThreadEntry } from '../ai'
import type { Person } from './birth'
import { capThread } from './followup'

export interface SavedReading {
  at: number // 寫好的時間（毫秒）
  reading: AiReading
  followups: ThreadEntry[] // 只有追問，不含解讀本身
}
export type SavedReadings = Record<string, SavedReading>

const PREFIX = 'ml-bazi-ai:'

// 生辰的 key：日期、性別、幾點幾分（沒有就用時辰）
export const birthKey = (p: Person): string => `${p.date}|${p.gender}|${p.clock && p.clock !== 'unknown' ? p.clock : p.timeIndex}`

// FNV-1a，兩個不同起點接起來：只用來分辨近況一不一樣，看不出原文
function hash(text: string): string {
  return [0x811c9dc5, 0x01000193].map((seed) => {
    let h = seed
    for (const c of new TextEncoder().encode(text)) h = Math.imul(h ^ c, 0x01000193) >>> 0
    return h.toString(36)
  }).join('')
}

export interface ReadingOf { birth: string; topic: string; luck: string; year: string; context: string | undefined }
const baseKey = (o: ReadingOf) => `${PREFIX}${o.birth}|${o.topic}|${o.luck}|${o.year}|`
export const readingKey = (o: ReadingOf): string => baseKey(o) + hash(o.context ?? '')

// 有寫近況：要同一段近況的才算；近況空白（重新打開頁面後都是空白）：找最近一次的
export function findReading(all: SavedReadings, o: ReadingOf): string | null {
  const exact = readingKey(o)
  if (o.context) return all[exact] ? exact : null
  const base = baseKey(o)
  return Object.keys(all).filter((k) => k.startsWith(base)).sort((a, b) => all[b].at - all[a].at)[0] ?? null
}

const isSaved = (v: unknown): v is SavedReading => {
  const s = v as SavedReading | undefined
  return !!s && typeof s.at === 'number' && typeof s.reading?.verdict === 'string' && Array.isArray(s.reading.paragraphs) && Array.isArray(s.followups)
}
const ownKeys = async (prefix: string) => (await keys()).filter((k): k is string => typeof k === 'string' && k.startsWith(prefix))

// 無痕模式等情況 IndexedDB 可能拒絕存取，讀不到就當作沒存過
export async function loadReadings(birth: string): Promise<SavedReadings> {
  try {
    const ks = await ownKeys(`${PREFIX}${birth}|`)
    const vs = await getMany(ks)
    return Object.fromEntries(ks.map((k, i) => [k, vs[i] as unknown]).filter((e): e is [string, SavedReading] => isSaved(e[1])))
  } catch {
    return {}
  }
}

// 「刪除生日」按過幾次：按下去之前就在等的回答，回來後不可以再寫進去
let wipes = 0
export const wipeCount = () => wipes

// since：開始等回答時的 wipeCount()。回傳有沒有寫（刪除過就不寫）；存不進去也算數，這次畫面照用
export async function saveReading(key: string, value: SavedReading, since: number): Promise<boolean> {
  if (since !== wipes) return false
  try {
    await set(key, { ...value, followups: capThread(value.followups) })
  } catch {
    // 存不進去就只在這次畫面使用
  }
  return since === wipes
}

// 按「刪除生日」：這台裝置上的八字解讀與追問全部清掉（包含改生日之前那幾份，key 裡有生日，不能留）
export async function clearReadings(): Promise<void> {
  wipes++
  try {
    await delMany(await ownKeys(PREFIX))
  } catch {
    // 沒有可清的東西
  }
}
