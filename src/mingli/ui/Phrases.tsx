// 大標題盡量斷在標點後面：每一小句是一塊，放得下才同一行
export default function Phrases({ text }: { text: string }) {
  return text.split(/(?<=[，。？！；：])/).map((t, i) => <span className="ml-v-ph" key={i}>{t}</span>)
}
