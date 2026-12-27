// 新介面用到的底圖與人物圖：檔名集中在這裡，換圖只改這個檔（或直接覆蓋同名檔案）
// 紫微與填生日的高解析背景還沒有，先用 public/mingli/east/ 現有的圖
export const IMAGES = {
  // 紀錄頁的孟婆（1024×1536 的直式人物圖）；首頁小卡另用 mengpo.webp
  recordsFigure: '/mingli/east/mengpo-full.webp',
  // 填生日頁右邊的背景（稿上約 1680×1120）
  birthBg: '/mingli/east/ziwei.webp',
  // 紫微頁的背景
  ziweiBg: '/mingli/east/ziwei.webp',
  // 八字頁：工作配文昌、感情配月老
  baziWork: '/mingli/east/wenchang-full.webp',
  baziLove: '/mingli/home/yuelao.webp',
  // 問一件事：梅花那半邊（塔羅的牌跟著使用者選的牌面，在 tarot/cardArt.ts）
  meihuaBg: '/mingli/east/meihua.webp',
} as const

export const zodiacImage = (sign: string) => `/mingli/zodiac/${sign}.webp`
export const bgOf = (url: string) => ({ backgroundImage: `url(${url})` })
