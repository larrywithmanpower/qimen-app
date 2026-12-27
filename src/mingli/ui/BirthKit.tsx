// 八字、紫微、本命星盤共用同一份生辰：帶入提示、舊版兩份不同時的選擇、換成另一份
import './birthKit.css'
import { personText, type Person } from '../storage/birth'

// 已經填過：列出帶入的內容，只問缺的欄位；要改整份按「改生辰」
export function BirthCarried({ person, need, onEdit }: { person: Person; need: string; onEdit: () => void }) {
  return (
    <div className="ml-bk-carried" data-testid="ml-prefill-note">
      <p className="ml-bk-line">已帶入你填過的生辰：<b>{personText(person)}</b></p>
      <p className="ml-bk-line">{need}</p>
      <button type="button" className="ml-ghost" data-testid="ml-birth-edit" onClick={onEdit}>改生辰</button>
    </div>
  )
}

// 舊版紫微、星盤存的生日不一樣：選一份共用，另一份留著
export function BirthChooser({ people, onPick }: { people: Person[]; onPick: (p: Person) => void }) {
  return (
    <div className="ml-bk-choose" data-testid="ml-birth-choose">
      <h1 className="ml-bk-title">要用哪一份生辰？</h1>
      <p className="ml-bk-line">你之前在紫微和本命星盤填了不一樣的生日。現在八字、紫微、星盤共用一份，請選一份；另一份會留著，之後可以換回來。</p>
      <div className="ml-bk-people">
        {people.map((p, i) => (
          <button key={i} type="button" className="ml-bk-person" data-testid="ml-birth-pick" onClick={() => onPick(p)}>
            <b>{personText(p)}</b>
            <span>{i === 0 ? '紫微填的' : '本命星盤填的'}</span>
          </button>
        ))}
      </div>
      <p className="ml-bk-line">生辰只存在這台裝置，不會上傳</p>
    </div>
  )
}

export function OtherBirths({ others, onPick }: { others: Person[]; onPick: (p: Person) => void }) {
  return others.map((p, i) => (
    <button key={i} type="button" className="ml-ghost" data-testid="ml-birth-swap" onClick={() => onPick(p)}>換成另一份：{personText(p)}</button>
  ))
}
