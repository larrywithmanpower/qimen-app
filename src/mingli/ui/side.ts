// 首頁「墨・東方／星・西方」選了哪一面，記在這台裝置；「我的」分頁照這個決定先開紫微還是星盤
export type Side = 'ink' | 'star'
const SIDE_KEY = 'ml-home-side'
export const readSide = (): Side => {
  try { return localStorage.getItem(SIDE_KEY) === 'star' ? 'star' : 'ink' } catch { return 'ink' }
}
export const saveSide = (s: Side) => {
  try { localStorage.setItem(SIDE_KEY, s) } catch { /* 無痕模式存不了就算了 */ }
}
