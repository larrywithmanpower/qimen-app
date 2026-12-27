// 星盤頁一打開看到的短句：照盤面挑，不叫 AI。長一點的說明在 cards.ts（頁尾「更詳細的說明」）
import { SIGNS, type Aspect, type AspectKind, type NatalChart, type PlanetPos, type Position, type Sign } from './engine'

type SignKey = 'sun' | 'moon' | 'asc' | 'mercury' | 'venus' | 'mars'
type HouseKey = 'sun' | 'moon' | 'venus'

// 依 SIGNS 順序：牡羊、金牛、雙子、巨蟹、獅子、處女、天秤、天蠍、射手、摩羯、水瓶、雙魚
const SIGN_TEXT: Record<SignKey, string[]> = {
  sun: [
    '想到就做，喜歡第一個試。急起來會漏掉細節，出手前多看一眼。',
    '做事穩，重視安全感。不喜歡臨時改變，給自己一點緩衝。',
    '好奇心強，學得快。興趣一多就容易分心，一次先顧一件。',
    '重感情，會照顧人。別人的話容易放在心上，先分清是不是在說你。',
    '大方、有自信，喜歡把事做得漂亮。沒人稱讚的時候，也要記得肯定自己。',
    '細心，看得到要改的地方。對自己太嚴時，先問做到八成夠不夠。',
    '會替兩邊想，跟誰都處得來。想太久會錯過，給自己定個期限。',
    '看事情很深，認定了就全心投入。放不下的事，找信得過的人說說。',
    '想看更大的世界，說話直。答應之前，先算一下時間夠不夠。',
    '有目標，肯慢慢來。別只顧著往前走，也要排休息的日子。',
    '想法獨立，不愛跟著別人走。看法不同時，先聽完再說。',
    '心軟，想像力好。別人的情緒接太多會累，要留時間獨處。',
  ],
  moon: [
    '情緒來得快、去得也快。生氣時先離開現場，十分鐘後再談。',
    '熟悉的東西讓你安心。心情不好時，好好吃一頓就會好一點。',
    '有人聊就會好起來。心煩時別只在腦中轉，說出來或寫下來。',
    '家和親近的人是你的靠山。受了委屈容易退回去，記得開口。',
    '需要有人看見你的用心。沒被注意到時，直接說「我希望你知道」。',
    '事情有條理你才安心。擔心的時候，先做一件能做完的小事。',
    '氣氛和諧你才放鬆。別把不滿都吞下去，挑一件小的先說。',
    '感受很深，表面看不出來。信得過的人，可以讓他多知道一點。',
    '需要空間和新鮮事。心情悶就出去走走，回來再面對那件事。',
    '先把事做好，再談心情。累了容易不說，偶爾讓人照顧你。',
    '習慣自己想清楚再說。需要獨處時先講一聲，別人才不會誤會。',
    '很容易感受到別人的心情。聽音樂或獨處一下，把自己找回來。',
  ],
  asc: [
    '給人直接、有活力的感覺。第一次見面別太快下結論，先聽對方說。',
    '給人沉穩、好相處的感覺。起步慢一點沒關係，先跟對方說你在想。',
    '給人機靈、健談的感覺。話題跳太快時，停下來等對方接話。',
    '給人溫和、會照顧人的感覺。慢熱會被當成冷淡，先打聲招呼。',
    '給人大方、有自信的感覺。別人容易注意到你，也多給別人機會說話。',
    '給人細心、有禮貌的感覺。太客氣會顯得有距離，先笑一下就好。',
    '給人優雅、好溝通的感覺。別為了大家都滿意，忘了自己想要什麼。',
    '給人沉穩、有點神祕的感覺。眼神容易讓人緊張，先說句輕鬆的話。',
    '給人開朗、隨性的感覺。說話太直時，補一句你的好意。',
    '給人成熟、有分寸的感覺。看起來嚴肅，主動聊點小事會好親近。',
    '給人友善、有自己風格的感覺。別人摸不透你時，多說一句你怎麼想。',
    '給人溫柔、好親近的感覺。不想答應的事，先說「我想一下」。',
  ],
  mercury: [
    '想到就說，反應很快。急的時候先讓對方把話講完。',
    '想清楚才開口，學過就記得牢。聽到不同意見，先聽完再決定。',
    '點子多，什麼都能聊。重要的事寫下來，才不會說過就忘。',
    '記性好，記得跟人有關的小事。心情不好時先別做重要決定。',
    '說話有感染力，會講故事。被問倒時，承認不知道也很好。',
    '擅長分析，抓得到錯誤。小地方別想太久，先交出去再改。',
    '說話有分寸，會看場合。選不出來時，先刪掉最不想要的。',
    '會追問到底，常常一句說中重點。心裡有疑問就直接問。',
    '想得遠，說話有趣。說完大方向，再補一個具體做法。',
    '說話有重點，做事有計畫。先說好消息，再說要改的地方。',
    '想法新，常看到別人沒想到的。講給別人聽時，舉一個例子。',
    '靠感覺理解事情，很會比喻。日期和數字要寫下來。',
  ],
  venus: [
    '喜歡就會主動。熱得快也退得快，穩定後要多點耐心。',
    '感情穩定實在，重視陪伴。偶爾換個地方約會，別總是一樣。',
    '喜歡聊得來的人。新鮮感過了以後，找一件事兩個人一起學。',
    '愛一個人就會照顧他。付出之前，先問對方需不需要。',
    '愛得大方，也想被重視。想聽稱讚就直說，別等對方猜。',
    '用幫忙表達關心。看到對方的優點，也要說出來。',
    '重視相處的和氣。有不滿就早點說，不用等到忍不住。',
    '愛得深，一認定就很專心。不安的時候問清楚，不要自己猜。',
    '喜歡能一起玩、一起成長的人。需要空間時，先跟對方說好。',
    '慢熱，但答應了就會負責。偶爾做一件浪漫的小事。',
    '喜歡像朋友一樣的相處。對方看不出你在意，要說出來。',
    '溫柔，很會體諒人。別把對方想得太完美，也要顧到自己。',
  ],
  mars: [
    '說做就做，越有挑戰越有勁。火氣上來時先去動一動。',
    '起步慢，但能做到最後。被催的時候，直接說你需要多久。',
    '反應快，能同時做好幾件事。每天先把一件做完再開新的。',
    '為了在乎的人特別有力氣。不高興要說出來，別悶著。',
    '有熱情，敢站出來。被冒犯時先停一下，再決定要不要回。',
    '做事有方法，一步一步來。先求做完，再求做好。',
    '喜歡跟人一起完成事情。拿不定主意時，先定一個期限。',
    '目標一定就很專注。壓力大時找個出口，別都放在心裡。',
    '為了相信的事很有衝勁。答應太多會做不完，先挑兩件。',
    '有紀律，肯為長遠的目標努力。排好工作，也排好休息。',
    '喜歡用新方法做事。跟人合作時，先說好各自負責什麼。',
    '有感覺才有動力。目標切小，才不會飄走。',
  ],
}

const HOUSE_TEXT: Record<HouseKey, string[]> = {
  sun: [
    '做自己的時候，你最有力。', '靠自己賺到、存到，你最踏實。', '說話、寫字、學新東西，你最有力。', '把家顧好，你就有力氣做別的事。',
    '創作、玩樂、陪孩子，你最發光。', '把每天的工作做好，你最有成就感。', '有搭檔一起，你做得更好。', '處理複雜的事，你比別人冷靜。',
    '去遠一點的地方、學新的東西，你最有力。', '在工作上做出成績，你最有動力。', '跟志同道合的人一起做，你最有力。', '留時間獨處，你才有力氣。',
  ],
  moon: [
    '心情會寫在臉上，顧好自己就會好。', '手邊有存款，你才安心。', '有人可以天天聊，你才安心。', '家裡安穩，你就安心。',
    '玩得開心，你的心情就好。', '作息規律，你的心就穩。', '身邊有固定的夥伴，你才安心。', '有一個可以說真心話的人，你才安心。',
    '出門走走、看看新東西，心情會變好。', '工作順，你的心就穩。', '有一群朋友在，你才安心。', '一個人靜一靜，你才會恢復。',
  ],
  venus: [
    '你本身就討人喜歡，不用刻意討好。', '你懂得花錢，也懂得挑好東西。', '你說話好聽，消息和緣分常從聊天來。', '你會把家裡弄得很舒服。',
    '談戀愛和創作時，你最有魅力。', '同事喜歡跟你一起做事。', '你很會經營兩個人的關係。', '你重視信任，感情要慢慢來。',
    '緣分常在旅行或學習的時候出現。', '工作上有人緣，主管容易欣賞你。', '朋友多，也常從朋友變成伴。', '你的喜歡放在心裡，要說出來別人才知道。',
  ],
}

// 一句話與說明用的片段
const ASC_LOOK = ['外表直爽', '外表沉穩', '外表靈活', '外表溫和', '外表大方', '外表細心', '外表親切', '外表冷靜', '外表開朗', '外表穩重', '外表獨特', '外表溫柔']
const SUN_LOOK = ['做事有衝勁', '做事踏實', '腦筋動得快', '很會照顧人', '待人大方', '做事細心', '待人公平', '做事專注', '看得很遠', '做事有目標', '想法獨立', '心思柔軟']
const MOON_LOOK = ['心裡很急', '心裡求穩', '心裡事情多', '心裡重感情', '心裡想被看見', '心裡求完整', '心裡怕衝突', '心裡很深', '心裡愛自由', '心裡求穩', '心裡有距離', '心裡很敏感']
const ASC_SEE = ['乾脆', '沉穩', '反應快', '體貼', '自信', '細心', '好相處', '冷靜', '開朗', '可靠', '特別', '溫柔']
const MOON_KNOW = [
  '你其實很怕等', '你不喜歡突然的變動', '你腦袋一直停不下來', '你會把別人的話放在心上', '你很需要被肯定', '你常常擔心做得不夠好',
  '你常把不滿吞下去', '你對在乎的事放不下', '你不喜歡被綁住', '你對自己要求很高', '你需要自己的空間', '你很容易被別人的心情影響',
]
const SUN_WANT = [
  '你要的不是安穩，是能放手去做。', '你要的不是刺激，是踏實。', '你要的不是答案，是新鮮的事。', '你要的不是面子，是有人在身邊。', '你要的不是第二名，是被看見。', '你要的不是稱讚，是把事情做對。',
  '你要的不是輸贏，是大家都舒服。', '你要的不是熱鬧，是真心。', '你要的不是照表走，是自由。', '你要的不是捷徑，是走得久。', '你要的不是跟大家一樣，是做自己。', '你要的不是道理，是有人懂。',
]
const ACT = [
  '今天挑一件拖著的事，現在就做五分鐘。', '今天留半小時，做一件讓自己舒服的事。', '今天把腦中的事寫成三行，只做第一行。', '今天打一通電話給家人。', '今天跟自己說一件做得好的事。', '今天有一件事做到八成就交出去。',
  '今天說一次「我比較想要這個」。', '今天把放在心裡的一件事，告訴信得過的人。', '今天走一條沒走過的路回家。', '今天找一個信得過的人，說一句「我有點累」。', '今天主動約一個朋友，聊十分鐘。', '今天睡前半小時不看手機。',
]

const NAME: Record<string, string> = { sun: '太陽', moon: '月亮', mercury: '水星', venus: '金星', mars: '火星', asc: '上升' }
const KIND: Record<AspectKind, string> = { 合: '靠在一起', 三分: '合得來', 六分: '互相幫忙', 四分: '互相拉扯', 對分: '站在兩邊' }
// 兩顆星的組合：[順的時候, 卡的時候]
const PAIR: Record<string, [string, string]> = {
  'sun-moon': ['想要的跟感受一致，這是你順手的地方。', '想做的跟心裡感受常不同調，決定前先問自己累不累。'],
  'sun-mercury': ['想到就說得出來，適合把想法講給人聽。', '話說得比想的快，重要的事先寫下來。'],
  'sun-venus': ['你自然就讓人喜歡，適合跟人合作。', '想做自己又想被喜歡，先選一個。'],
  'sun-mars': ['想做就有力氣做，適合帶頭開始。', '好勝心強，容易把力氣用在爭贏上，先選值得的事。'],
  'sun-asc': ['你是什麼樣的人，別人一看就知道。', '別人看到的跟你想的不一樣，多說一句就清楚。'],
  'moon-mercury': ['心情說得出來，也聽得懂別人的感受。', '心情會影響你怎麼想，情緒過了再回訊息。'],
  'moon-venus': ['你很會照顧人的感受，人緣好。', '想被疼又不好意思說，今天試著說出口。'],
  'moon-mars': ['有情緒時去動一動，會變成動力。', '情緒一來就想馬上反應，先走一圈再說。'],
  'moon-asc': ['心情寫在臉上，別人容易懂你。', '心裡累了臉上看不出來，要用說的。'],
  'mercury-venus': ['說話好聽，適合寫字和談事情。', '怕說錯話而不說，挑重點講就好。'],
  'mercury-mars': ['反應快，說到就能做到。', '話容易說得太衝，先放慢一點。'],
  'mercury-asc': ['你給人聰明、好聊的感覺。', '你的意思常被聽錯，說完問一句「這樣清楚嗎」。'],
  'venus-mars': ['喜歡就會行動，感情和創作都有熱度。', '想靠近又怕太快，跟對方說你的步調。'],
  'venus-asc': ['你給人舒服的感覺，第一印象好。', '想直接，又怕太直接，常常自己跟自己拉扯。'],
  'mars-asc': ['你給人有行動力的感覺，適合先開口。', '別人會覺得你在趕，放慢一點說。'],
}
const ORDER = ['sun', 'moon', 'mercury', 'venus', 'mars', 'asc']

const at = (s: Sign) => SIGNS.indexOf(s)
const deg = (p: Position) => `${p.sign} ${p.deg}°${String(p.min).padStart(2, '0')}′`

export interface ShortItem { key: string; label: string; title: string; sign?: Sign; text: string; basis: string }
export interface ShortReading {
  title: string; lead: string; act: string; basis: string
  big: ShortItem[]
  personal: ShortItem[]
  houses: ShortItem[]
  aspects: ShortItem[]
}

// 表格與依據用：不知道出生時間、剛好那天換星座 → 兩個都寫；月亮不知道時間不寫單一度數（一天走 13°）
export function posText(c: NatalChart, p: PlanetPos): string {
  const r = c.signRange[p.id as keyof NatalChart['signRange']]
  if (r) return `${r[0].sign}或${r[1].sign}（看出生時間）`
  if (p.id === 'moon' && !c.timeKnown && c.moonRange) return `${p.sign} ${c.moonRange[0].deg}°～${c.moonRange[1].deg}°`
  return deg(p)
}
const planetBasis = (c: NatalChart, p: PlanetPos) => [posText(c, p), p.house ? `第 ${p.house} 宮` : '', p.retro ? '逆行' : ''].filter(Boolean).join('，')

export function shortReading(c: NatalChart): ShortReading {
  const by = Object.fromEntries(c.planets.map((p) => [p.id, p])) as Record<string, PlanetPos>
  const range = (id: string) => c.signRange[id as keyof NatalChart['signRange']]

  const planet = (id: 'sun' | 'moon' | 'mercury' | 'venus' | 'mars', label: string, full: boolean): ShortItem => {
    const p = by[id]
    const r = range(id)
    const name = (s: string) => (full ? `${s}座` : `${NAME[id]}${s}`)
    if (r) {
      const [a, b] = r.map((x) => x.sign)
      return {
        key: id, label, title: `${name(a)}或${b}${full ? '座' : ''}`, basis: `${NAME[id]}那天從${a}走進${b}，要有出生時間才能確定`,
        text: `像${a}：${SIGN_TEXT[id][at(a)]}像${b}：${SIGN_TEXT[id][at(b)]}`,
      }
    }
    return { key: id, label, title: name(p.sign), sign: p.sign, text: SIGN_TEXT[id][at(p.sign)], basis: planetBasis(c, p) }
  }
  const big = [planet('sun', '太陽', true), planet('moon', '月亮', true)]
  if (c.asc) big.push({ key: 'asc', label: '上升', title: `${c.asc.sign}座`, sign: c.asc.sign, text: SIGN_TEXT.asc[at(c.asc.sign)], basis: deg(c.asc) })

  // 一句話：外表（上升，沒有就看太陽）＋心裡（月亮）；那天換星座、確定不了的就不拿來說
  const sun = range('sun') ? null : at(by.sun.sign)
  const moon = range('moon') ? null : at(by.moon.sign)
  const asc = c.asc ? at(c.asc.sign) : null
  const looks = [asc !== null ? ASC_LOOK[asc] : sun !== null ? SUN_LOOK[sun] : '', moon !== null ? MOON_LOOK[moon] : ''].filter(Boolean)
  const lead = [
    asc !== null && moon !== null ? `別人先看到你的${ASC_SEE[asc]}，熟了才知道${MOON_KNOW[moon]}。` : moon !== null ? `熟了的人才知道，${MOON_KNOW[moon]}。` : '',
    sun !== null ? SUN_WANT[sun] : '',
  ].join('')
  const actSign = moon ?? sun
  const basis = [asc !== null && `上升${SIGNS[asc]}`, moon !== null && `月亮${SIGNS[moon]}`, sun !== null && `太陽${SIGNS[sun]}`].filter(Boolean).join('、')

  return {
    title: looks.length ? `${looks.join('，')}。` : '你出生那天，日月都在換星座。',
    lead: lead || '太陽和月亮那天都換了星座，補上出生時間，就看得到完整的說明。',
    act: actSign !== null ? ACT[actSign] : '翻一下出生證明，上面有出生時間。',
    basis: basis || '太陽、月亮當天都換星座',
    big,
    personal: [planet('mercury', '怎麼想', false), planet('venus', '怎麼愛', false), planet('mars', '怎麼衝', false)],
    houses: c.timeKnown
      ? (['sun', 'moon', 'venus'] as const).map((id) => ({
          key: `h-${id}`, label: '', title: `${NAME[id]}在第 ${by[id].house} 宮`, text: HOUSE_TEXT[id][by[id].house! - 1], basis: planetBasis(c, by[id]),
        }))
      : [],
    aspects: tightAspects(c).slice(0, 3).map((a) => {
      const [x, y] = [a.a as string, a.b as string].sort((p, q) => ORDER.indexOf(p) - ORDER.indexOf(q))
      const hard = a.kind === '四分' || a.kind === '對分'
      return {
        key: `asp-${x}-${y}`, label: '', title: `${NAME[x]}和${NAME[y]}${KIND[a.kind]}`, text: PAIR[`${x}-${y}`][hard ? 1 : 0],
        basis: `${a.kind === '合' ? '合相' : `${a.kind}相`}，差 ${a.orb.toFixed(1)}°`,
      }
    }),
  }
}

// 最明顯的相位：日月水金火之間、或跟上升，越精準越前面
// 不知道出生時間時，月亮一天走 13°，相位可能根本不存在，所以不列月亮；當天換星座的行星也不列
export function tightAspects(c: NatalChart): Aspect[] {
  return c.aspects
    .filter((a) => ORDER.includes(a.a) && ORDER.includes(a.b))
    .filter((a) => c.timeKnown || ![a.a, a.b].some((id) => id === 'moon' || id in c.signRange))
    .sort((x, y) => x.orb - y.orb)
}
