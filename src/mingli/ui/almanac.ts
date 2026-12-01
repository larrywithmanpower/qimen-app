import { Solar, LunarUtil } from 'lunar-javascript'
import { taipeiYmd } from './today'

// 首頁東方「今日黃曆」：干支、農曆日、宜忌、沖煞、財神喜神方位，一律照台灣日期算，不叫 AI

// lunar-javascript 回簡體字；宜忌、方位、值神用到的簡體字逐字換成繁體（只收這幾類會出現的字）
const T: Record<string, string> = {
  开: '開', 绘: '繪', 齐: '齊', 斋: '齋', 庙: '廟', 谢: '謝', 订: '訂', 纳: '納', 问: '問', 归: '歸', 宁: '寧',
  帐: '帳', 进: '進', 坟: '墳', 启: '啟', 钻: '鑽', 寿: '壽', 殓: '殮', 门: '門', 动: '動', 竖: '豎', 坏: '壞',
  补: '補', 盖: '蓋', 厕: '廁', 仓: '倉', 涂: '塗', 桥: '橋', 筑: '築', 扫: '掃', 饰: '飾', 墙: '牆', 马: '馬',
  挂: '掛', 财: '財', 买: '買', 车: '車', 产: '產', 雇: '僱', 佣: '傭', 货: '貨', 机: '機', 经: '經', 络: '絡',
  酝: '醞', 酿: '釀', 铸: '鑄', 种: '種', 渔: '漁', 网: '網', 养: '養', 习: '習', 艺: '藝', 学: '學', 发: '髮',
  见: '見', 贵: '貴', 针: '針', 头: '頭', 猎: '獵', 会: '會', 亲: '親', 医: '醫', 词: '詞', 讼: '訟', 库: '庫',
  疗: '療', 诸: '諸', 馀: '餘', 丧: '喪', 断: '斷', 蚁: '蟻', 无: '無', 东: '東', 龙: '龍', 匮: '匱', 陈: '陳',
  黄: '黃', 满: '滿', 执: '執', 闭: '閉',
}
export const trad = (s: string) => [...s].map((c) => T[c] ?? c).join('')

// 農曆月日：十月廿三、正月初一
// 台灣農民曆寫「十一月」「十二月」，不寫冬月、臘月
const LUNAR_MONTH_TW: Record<string, string> = { 冬: '十一', 腊: '十二' }

const NOTES = ['餘事勿取', '諸事不宜']

export interface Almanac {
  ganzhi: string // 丙午年 己亥月 己酉日
  lunar: string // 十月廿三
  yi: string[]
  // 宜裡的「餘事勿取」（其他事都不要做）不是一件事，另外當備註顯示
  yiNote: string
  ji: string[]
  chong: string // 沖兔
  sha: string // 煞東
  cai: string // 財神方位
  xi: string // 喜神方位
  tianShen: string // 值日神，例：青龍
  zhiXing: string // 十二建星（建除）：建除滿平定執破危成收開閉其中一個
  luck: '黃道' | '黑道'
}

export function almanacOf(at: Date = new Date()): Almanac {
  const [y, m, d] = taipeiYmd(at)
  const l = Solar.fromYmd(y, m, d).getLunar()
  const raw = l.getMonthInChinese()
  const month = `${l.getMonth() < 0 ? '閏' : ''}${LUNAR_MONTH_TW[raw.replace('闰', '')] ?? raw.replace('闰', '')}`
  return {
    ganzhi: `${l.getYearInGanZhi()}年 ${l.getMonthInGanZhi()}月 ${l.getDayInGanZhi()}日`,
    lunar: `${month}月${l.getDayInChinese()}`,
    yi: l.getDayYi().map(trad).filter((t: string) => !NOTES.includes(t)),
    yiNote: l.getDayYi().map(trad).find((t: string) => NOTES.includes(t)) ?? '',
    ji: l.getDayJi().map(trad),
    chong: `沖${trad(l.getDayChongShengXiao())}`,
    sha: `煞${trad(l.getDaySha())}`,
    cai: trad(l.getDayPositionCaiDesc()),
    xi: trad(l.getDayPositionXiDesc()),
    tianShen: trad(l.getDayTianShen()),
    zhiXing: trad(l.getZhiXing()),
    luck: l.getDayTianShenLuck() === '吉' ? '黃道' : '黑道',
  }
}

// 給測試用：套件所有可能出現的宜忌詞
export const ALL_YI_JI: string[] = LunarUtil.YI_JI
