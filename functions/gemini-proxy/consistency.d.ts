// consistency.js 的型別宣告（前端 src/mingli/ai.ts 直接共用同一份盤面核對）
type Kind = 'tarot' | 'meihua' | 'ziwei' | 'bazi' | 'combo'
export interface ChartIssue { type: string; message: string }
export function chartIssues(kind: Kind, facts: unknown, text: string): ChartIssue[]
export function chartProblems(kind: Kind, facts: unknown, text: string): string[]
export function isSoftIssue(issue: ChartIssue): boolean
