// 紫微、星盤左上角：是誰的盤、改生日
import type { Person } from '../storage/birth'
import { TIMES } from '../storage/times'
import { lunarDayText, lunarMonthText, solarToLunar } from './lunarDate'

export function BirthWho({ person, city, assumed, onEdit }: { person: Person; city?: string; assumed?: number; onEdit: () => void }) {
  const [y, m, d] = person.date.split('-').map(Number)
  const lunar = solarToLunar(person.date)
  const clock = person.clock && person.clock !== 'unknown' ? person.clock : ''
  const hour = typeof person.timeIndex === 'number' ? `${TIMES[person.timeIndex][0]}時` : ''
  // 星盤要準到幾點幾分：只知道時辰也算不知道，性別也用不到
  const time = city ? clock || '不知道幾點幾分' : clock ? `${clock}${hour ? `（${hour}）` : ''}` : hour || (assumed === undefined ? '不知道時間' : `先當成${TIMES[assumed][0]}時`)
  return (
    <>
      <p className="ml-bh-who" data-testid="ml-who">
        {!city && person.gender && `${person.gender}，`}國曆 {y} 年 {m} 月 {d} 日 {time}<br />
        {city ?? `農曆${lunarMonthText(lunar.m, lunar.leap)}${lunarDayText(lunar.d)}`}
      </p>
      <button type="button" className="ml-v-ol ml-bh-edit" data-testid="ml-redo" onClick={onEdit}>改生日</button>
    </>
  )
}
