// 新介面用到的底圖與人物圖：檔名集中在這裡，換圖只改這個檔（或直接覆蓋同名檔案）
// 孟婆大圖、紫微與填生日的高解析背景還沒有，先用 public/mingli/east/ 現有的圖
export const IMAGES = {
  // 紀錄頁的孟婆（稿上的位置是 640×960 的直式人物圖）
  recordsFigure: '/mingli/east/mengpo.webp',
  // 填生日頁右邊的背景（稿上約 1680×1120）
  birthBg: '/mingli/east/ziwei.webp',
  // 紫微頁的背景
  ziweiBg: '/mingli/east/ziwei.webp',
  // 八字頁：工作配文昌、感情配月老
  baziWork: '/mingli/east/wenchang-full.webp',
  baziLove: '/mingli/home/yuelao.webp',
  // 問一件事：梅花那半邊、塔羅的三張牌
  meihuaBg: '/mingli/east/meihua.webp',
  tarotBack: '/mingli/tarot/back.webp',
  tarotFace: '/mingli/tarot/major-17.webp',
} as const

export const zodiacImage = (sign: string) => `/mingli/zodiac/${sign}.webp`
export const bgOf = (url: string) => ({ backgroundImage: `url(${url})` })
