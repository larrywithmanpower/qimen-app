// 紫微的白話解讀：全部用規則拼，不叫 AI、不扣次數；每段都附依據
// 說法取自知識卡（functions/gemini-proxy/cards/ziwei.txt）的星曜與四化意思，改寫成對使用者說的話
import type { HoroscopeFacts, HoroscopeLayer, ZiweiFacts, ZiweiPalace, ZiweiStar } from '../engine'
import { BRANCHES, palaceByBranch } from './readout'

export interface PlainBlock { title: string; lead: string; act: string; basis: string }
export interface PlainPeriod { label: string; text: string; basis: string }

interface StarText {
  // 命宮：一句話、說明、可以做的事；also 是當第二顆星時補的一句
  self: [string, string, string]
  also: string
  // 官祿宮：一句話、適合的工作、可以做的事
  job: [string, string, string]
  // 夫妻宮：一句話、說明、可以做的事
  love: [string, string, string]
  // 這十年
  decade: string
}

const STARS: Record<string, StarText> = {
  紫微: {
    self: ['你習慣自己扛，也在意被尊重。', '大家遇到事會先看你怎麼決定。你撐得住場面，只是不太肯開口說累。', '這週挑一件事，直接請別人幫忙。'],
    also: '你心裡有一把尺，不喜歡被人推著走。',
    job: ['適合站在帶頭的位置。', '管理、專案負責人、自己開業都合適。別人聽你的，但你也要聽得進不同意見。', '開會時先讓別人講完，你再下結論。'],
    love: ['你希望對方撐得起你的期待。', '你欣賞有主見的人，兩個人都強的時候容易比誰說了算。', '先講好哪些事誰決定，少一半爭執。'],
    decade: '站到帶頭的位置，責任變多，別人也更看重你',
  },
  天機: {
    self: ['你想得快，也容易想太多。', '別人還沒開口，你已經想好幾種做法，常常還沒動手就先累了。', '想到第三個就停，先挑一個做。'],
    also: '你腦子轉得快，點子多，計畫也常改。',
    job: ['靠動腦和想辦法吃飯。', '企劃、分析、資訊、顧問這類要動腦的工作合適。事情太單調你會待不住。', '每次只改一個地方，改完再想下一個。'],
    love: ['你想很多，對方卻不一定知道。', '你會在心裡推演對方的意思，猜久了就有距離。', '猜到第二次就直接問。'],
    decade: '常要換方法、換跑道，靠腦筋靈活過關',
  },
  太陽: {
    self: ['你習慣照顧別人，常忘了自己。', '你做事大方，不太藏話，別人有事會先想到你。付出沒被看見時，心裡會悶。', '這週留一個晚上只給自己。'],
    also: '你待人熱心，事情攤開來講最自在。',
    job: ['適合站到人前，把事情講清楚。', '教學、公共事務、業務、對外窗口都合適。名聲比收入先到。', '答應之前，先問清楚要做到哪裡。'],
    love: ['你給得多，卻很少說。', '你習慣默默照顧對方，對方不一定看得出來。', '這週直接說一次你做了什麼。'],
    decade: '走到人前，做的事會被更多人看見',
  },
  武曲: {
    self: ['你說到做到，話卻不多。', '你重結果、不愛繞圈子，事情交給你別人放心。講話太直，有時會讓人以為你在生氣。', '講重點之前，先說一句「辛苦了」。'],
    also: '你務實，重數字，做了決定就會去做。',
    job: ['靠真本事和執行力吃飯。', '財務、工程、製造、營運這類看得到結果的工作合適。', '把這個月做成的三件事寫下來，拿給主管看。'],
    love: ['你用做的，不用說的。', '你把對對方好放在行動裡，對方有時想聽的是一句話。', '今天說一句平常不會說的好聽話。'],
    decade: '靠真本事說話，收入和專業是重點',
  },
  天同: {
    self: ['你好相處，也容易一拖再拖。', '你不愛跟人爭，身邊的人跟你在一起很放鬆。想做的事常常等到最後才動。', '挑一件拖最久的事，今天先做十分鐘。'],
    also: '你性子溫和，懂得讓自己舒服。',
    job: ['適合能照顧人、步調穩的工作。', '服務、教育、餐飲、社福這類跟人相處的工作合適。', '每天先做一件最不想做的，再做喜歡的。'],
    love: ['你要的是舒服，不是轟轟烈烈。', '你願意讓，也常把不滿放在心裡，久了對方不知道你在意什麼。', '有一件不喜歡的事，這週溫和地說出來。'],
    decade: '步調放慢，日子求安穩，也可以重新找喜歡的事',
  },
  廉貞: {
    self: ['你原則分明，感情也深。', '你對喜歡的人和事很投入，看不順眼的就很難勉強。情緒上來時，容易把話說重。', '生氣的時候，隔一晚再回訊息。'],
    also: '你有自己的界線，也很會跟人打交道。',
    job: ['適合講規矩又要懂人情的工作。', '法務、行政、公關、設計都合適。你守得住界線，也會看場面。', '規則先寫下來，再跟人談例外。'],
    love: ['你愛得深，也容易放不下。', '你在意對方是不是一樣用心，一點小事就會想很久。', '把在意的事講成一句請求，不要講成指責。'],
    decade: '人際往來變多，規矩和界線要先講清楚',
  },
  天府: {
    self: ['你求穩，大家靠你撐著。', '你會先算好後路才行動，東西交給你管最讓人放心。改變來得太快時，你會想等等看。', '挑一件小事，不等準備好就先試。'],
    also: '你穩重，懂得留後路。',
    job: ['適合管資源、守成果。', '財務、行政管理、不動產、倉儲營運都合適。你能把散亂的東西整理好。', '每一季挑一樣舊做法換新的。'],
    love: ['你給的是安穩，不太會撒嬌。', '你把生活打理得好，對方有時會想要一點新鮮感。', '這個月安排一次沒去過的地方。'],
    decade: '守住已經有的，慢慢累積，不急著衝',
  },
  太陰: {
    self: ['你心思細，感受放在心裡。', '你看得到別人沒注意到的小地方，也容易把別人的情緒帶回家。', '睡前寫下三件今天掛心的事，寫完就放下。'],
    also: '你細心，在意家和安全感。',
    job: ['適合需要細心和耐心的工作。', '設計、會計、照護、文字編輯都合適。你做得仔細，別人不一定知道花了多少時間。', '交出去時，附一句你多做了什麼。'],
    love: ['你很溫柔，也很需要安全感。', '你會記得對方的小事，也希望對方記得你的。沒說出口的期待，容易變成失望。', '想要什麼就直接說，不要等對方猜。'],
    decade: '心力多半放在家裡和存錢，適合慢慢累積',
  },
  貪狼: {
    self: ['你什麼都想試，魅力也來自這裡。', '你學得快、跟誰都聊得來。想要的東西太多時，每一樣都只做到一半。', '列出三個想做的，先留一個。'],
    also: '你好奇心重，人緣也好。',
    job: ['適合跟人打交道、變化多的工作。', '業務、行銷、演藝、開發新市場都合適。你能把陌生人變成朋友。', '同時進行的案子，最多留三個。'],
    love: ['你有吸引力，也怕無聊。', '新鮮感讓你投入，相處久了要一起找新的事做。', '跟對方約一件兩個人都沒試過的事。'],
    decade: '交際和機會變多，想要的也變多，要先選好方向',
  },
  巨門: {
    self: ['你看得出問題，話也說得直。', '你不會隨便相信一件事，會問到底。同一句話，你說得準，別人聽起來可能很刺。', '先說一句認同，再說你的疑問。'],
    also: '你會分析，也很會講，習慣先問清楚。',
    job: ['靠分析和一張嘴吃飯。', '企劃、教學、客服、談判都適合你。急起來話會太衝。', '重要的話先寫三點，再開口。'],
    love: ['你們的問題，多半出在怎麼講。', '你想把事情弄清楚，對方聽起來像在質問。', '把「你為什麼」改成「我想知道」。'],
    decade: '靠說話和溝通做事，話要先想過再說',
  },
  天相: {
    self: ['你會看場面，也常替別人著想。', '你習慣把事情安排得大家都過得去，自己真正想要的反而最後才說。', '下次有人問你意見，先說自己想要的。'],
    also: '你重體面，也願意當中間協調的人。',
    job: ['適合協調和輔助決策。', '祕書、人資、幕僚、品管都合適。你能讓兩邊的人坐下來談。', '答應幫忙前，先看自己手上的事排得下嗎。'],
    love: ['你重視相處的和氣。', '你會配合對方，配合久了自己也會累。', '這週有一件事由你決定，別再說都可以。'],
    decade: '多半在協調人和事，名聲和信用是資產',
  },
  天梁: {
    self: ['你像大家的長輩，看得比較遠。', '別人有事會來問你，你也願意給意見。講多了，對方會覺得被唸。', '先問「你想聽意見，還是想有人聽」。'],
    also: '你願意照顧人，做事講道理。',
    job: ['適合給人建議、處理麻煩事。', '醫療、法律、教育、顧問都合適。棘手的事到你手上會慢慢解開。', '幫忙之前，先問對方要你做到哪一步。'],
    love: ['你照顧人，也容易管太多。', '你是擔心，對方有時會覺得被當小孩。', '這次先讓對方照自己的方法做。'],
    decade: '有長輩或前輩幫你，也輪到你照顧別人',
  },
  七殺: {
    self: ['你敢衝，也常常一個人扛。', '你決定了就去做，不怕重新開始。速度太快時，身邊的人會跟不上。', '出發前花五分鐘，跟一起做的人說一次計畫。'],
    also: '你有衝勁，喜歡自己作主。',
    job: ['適合獨當一面、有挑戰的工作。', '創業、業務開發、工程現場、需要快速決定的工作都合適。', '大決定先睡一晚，隔天再送出。'],
    love: ['你來得快，也需要自己的空間。', '你喜歡就會直接行動，被管太緊會想逃。', '先說好每週留給彼此的時間和自己的時間。'],
    decade: '變動大，要自己做決定，適合開一條新路',
  },
  破軍: {
    self: ['你不喜歡照舊，想改就會動手。', '你能把老問題打掉重來，也常在快完成時又想換。', '先把手上這件做完，再開新的。'],
    also: '你喜歡變化，不怕打掉重來。',
    job: ['適合開創和改造。', '新創、研發、設計改版、整頓舊部門都合適。照表操課的工作你會待不久。', '改之前，先把原本能用的留一份。'],
    love: ['你需要新鮮，也怕被綁住。', '你在感情裡敢投入，相處一平淡就想改變什麼。', '想改變時，先跟對方說想改哪一件。'],
    decade: '舊的會換成新的，先留好預備金再改',
  },
}

const HELPERS = ['左輔', '右弼', '天魁', '天鉞']
const SHARP: Record<string, string> = {
  擎羊: '你性子急的時候會直接硬碰，先停三秒再回。',
  陀羅: '你會把事情放在心裡反覆想，寫下來會輕一點。',
  火星: '你火氣來得快，去得也快。',
  鈴星: '你表面沒事，心裡其實記著。',
  地空: '你想法跟別人不一樣，錢和計畫要多留一點空間。',
  地劫: '你想法跟別人不一樣，錢和計畫要多留一點空間。',
}
const SELF_MUT: Record<string, string> = {
  祿: '機會常常自己找上你。',
  權: '你喜歡事情由自己作主。',
  科: '你做的事容易被人記得。',
  忌: '在意的事會放很久，記得找人說說。',
}
// 四化落在感情那一宮
const LOVE_MUT: Record<string, string> = {
  祿: '你們的緣分不錯，相處裡的好意要說出來。',
  權: '兩個人都想作主，大事先講好怎麼決定。',
  科: '朋友介紹或有禮貌的相處方式比較適合你們。',
  忌: '這一塊你容易放在心上，早點講開比較好。',
}
const JOB_MUT: Record<string, string> = {
  祿: '工作上的機會比較多，可以主動爭取。',
  權: '你在工作上會慢慢握有決定權。',
  科: '專業和名聲會幫你帶來機會。',
  忌: '工作容易讓你放不下，下班後要留時間休息。',
}
const DECADE_MUT: Record<string, string> = {
  祿: '機會和收入比較順',
  權: '事情會開始由你作主',
  科: '名聲和貴人會幫上忙',
  忌: '有些事會卡比較久，早點找人一起處理',
}
// 今年（這個月、今天）的重心落在哪一宮，就是哪一方面的事
const TOPIC: Record<string, { name: string; base: string; stuck: string }> = {
  命宮: { name: '自己的事', base: '重心回到自己身上，適合重新想想你要什麼。', stuck: '自己的事會想比較多，先挑一件最要緊的處理。' },
  兄弟: { name: '手足和合夥人', base: '跟手足、合夥人的往來變多，適合一起做點事。', stuck: '跟手足、合夥人的錢和分工要先講清楚。' },
  夫妻: { name: '感情和伴侶', base: '重心在感情和身邊的伴，多留時間相處。', stuck: '跟伴侶之間有話就早點說，別放著。' },
  子女: { name: '孩子、晚輩和你的作品', base: '重心在孩子、晚輩或你自己的作品上。', stuck: '孩子、晚輩或作品會讓你多花心思，步調放慢一點。' },
  財帛: { name: '錢', base: '重心在賺錢和花錢，適合把帳整理一次。', stuck: '花錢前先隔一天再決定，借貸要寫下來。' },
  疾厄: { name: '身體和作息', base: '重心在身體和作息，先把睡眠顧好。', stuck: '別硬撐，作息先調回來，不舒服就去看醫生。' },
  遷移: { name: '外出和換環境', base: '在外面跑的機會變多，適合換個環境看看。', stuck: '出門和換環境容易有變數，行程多留一點時間。' },
  僕役: { name: '同事和朋友', base: '重心在同事、朋友身上，會認識新的人。', stuck: '跟同事、朋友之間的錢和責任要講明白。' },
  官祿: { name: '工作', base: '重心在工作，適合把一件事做出成績。', stuck: '工作上會有卡住的地方，先問清楚要什麼再動手。' },
  田宅: { name: '家和房子', base: '重心在家裡和房子，適合整理住的地方。', stuck: '家裡或房子的事會比較費心，簽約前多看一次。' },
  福德: { name: '心情和休息', base: '重心在心情和休息，做點自己喜歡的事。', stuck: '心裡容易裝太多事，每天留半小時不看手機。' },
  父母: { name: '長輩和主管', base: '跟長輩、主管的往來變多，可以多請教。', stuck: '跟長輩、主管的想法會有落差，文件和承諾先看清楚。' },
}
const TOPIC_MUT: Record<string, (t: string) => string> = {
  祿: (t) => `${t}這一塊比較順，可以多放一點心力。`,
  權: (t) => `${t}這一塊會由你拿主意，先想好要做到哪裡。`,
  科: (t) => `${t}這一塊有人願意幫忙，可以開口請教。`,
}

const topicOf = (p: ZiweiPalace) => TOPIC[p.name] ?? TOPIC.命宮
const starLabel = (s: ZiweiStar) => `${s.name}${s.brightness ?? ''}${s.mutagen ? `化${s.mutagen}` : ''}`
const list = (stars: ZiweiStar[]) => stars.map(starLabel).join('、')
const opposite = (facts: ZiweiFacts, p: ZiweiPalace) =>
  palaceByBranch(facts, BRANCHES[(BRANCHES.indexOf(p.branch as (typeof BRANCHES)[number]) + 6) % 12])
const gong = (name: string) => (name.endsWith('宮') ? name : `${name}宮`)

// 這一宮看哪幾顆主星：沒有主星就借對宮的
function mainOf(facts: ZiweiFacts, p: ZiweiPalace): { majors: ZiweiStar[]; basis: string } {
  const minors = p.minorStars.length ? `、${p.minorStars.map((x) => `${x.name}${x.mutagen ? `化${x.mutagen}` : ''}`).join('、')}` : ''
  if (p.majorStars.length) return { majors: p.majorStars, basis: `${list(p.majorStars)}${minors}` }
  const o = opposite(facts, p)
  return { majors: o.majorStars, basis: `沒有主星${minors}，借對宮${gong(o.name)}的${list(o.majorStars)}` }
}

const mutagenIn = (p: ZiweiPalace) => [...p.majorStars, ...p.minorStars].find((s) => s.mutagen)?.mutagen

function block(facts: ZiweiFacts, name: string, pick: 'self' | 'job' | 'love', extra: (p: ZiweiPalace) => string): PlainBlock {
  const p = facts.palaces.find((x) => x.name === name)!
  const { majors, basis } = mainOf(facts, p)
  const t = STARS[majors[0].name][pick]
  return { title: t[0], lead: `${t[1]}${extra(p)}`, act: t[2], basis: `${gong(name)}在${p.branch}，${basis}` }
}

// 整張盤：一句話、工作、感情與人際
export function plainReading(facts: ZiweiFacts): { self: PlainBlock; job: PlainBlock; love: PlainBlock } {
  const self = block(facts, '命宮', 'self', (p) => {
    const { majors } = mainOf(facts, p)
    const o = opposite(facts, p)
    const second = majors[1] ? STARS[majors[1].name].also : ''
    const mut = mutagenIn(p)
    const sharp = p.minorStars.find((s) => SHARP[s.name])
    const help = [...p.minorStars, ...o.minorStars].some((s) => HELPERS.includes(s.name))
    return `${second}${mut ? SELF_MUT[mut] : sharp ? SHARP[sharp.name] : ''}${help ? '願意幫你的人不少。' : ''}`
  })
  const soul = facts.palaces.find((x) => x.name === '命宮')!
  const o = opposite(facts, soul)
  const helpers = o.minorStars.filter((s) => HELPERS.includes(s.name))
  if (helpers.length) self.basis += `；對宮${gong(o.name)}有${helpers.map((s) => s.name).join('、')}`
  return {
    self,
    job: block(facts, '官祿', 'job', (p) => JOB_MUT[mutagenIn(p) ?? ''] ?? ''),
    love: block(facts, '夫妻', 'love', (p) => LOVE_MUT[mutagenIn(p) ?? ''] ?? ''),
  }
}

// 這十年：看那十年的命宮坐什麼星
export function plainDecade(facts: ZiweiFacts, hs: HoroscopeFacts, word: string): PlainPeriod {
  const p = palaceByBranch(facts, hs.decadal.soulBranch)
  const { majors, basis } = mainOf(facts, p)
  const mut = mutagenIn(p)
  const range = hs.isChildhood ? `還沒進第一個十年，先看小時候這幾年：` : `${p.decadalRange[0]} 到 ${p.decadalRange[1]} 歲`
  return {
    label: word,
    text: `${range}${STARS[majors[0].name].decade}${mut ? `，${DECADE_MUT[mut]}` : ''}。`,
    basis: `${hs.isChildhood ? '童限' : '大限'}在${p.branch}，${basis}`,
  }
}

const LAYER_NAME: Record<string, string> = { yearly: '流年', monthly: '流月', daily: '流日' }

// 今年、這個月、今天：看那段時間的命宮落在本命哪一宮，有沒有四化落進來
export function plainPeriod(facts: ZiweiFacts, L: HoroscopeLayer, word: string): PlainPeriod {
  const p = palaceByBranch(facts, L.soulBranch)
  // 忌最需要提醒，排最前面
  const here = L.mutagens.filter((m) => m.branch === L.soulBranch).sort((a, b) => Number(b.mutagen === '忌') - Number(a.mutagen === '忌'))
  const t = topicOf(p)
  const lead = here[0]
  const text = !lead ? t.base : lead.mutagen === '忌' ? t.stuck : TOPIC_MUT[lead.mutagen](t.name)
  const muts = here.length ? here.map((m) => `${m.star}化${m.mutagen}`).join('，') : `這一宮是本命的${gong(p.name)}`
  return { label: L.layer === 'yearly' ? `${word}${L.stem}${L.branch}` : word, text, basis: `${LAYER_NAME[L.layer]}命宮在${p.branch}，${muts}` }
}
