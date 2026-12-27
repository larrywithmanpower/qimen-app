// 記憶體假的 idb-keyval：vi.mock('idb-keyval', async () => (await import('…/fakeDb')).fakeIdb())
export const db = new Map<string, unknown>()
export const broken = { on: false }
export const fakeIdb = () => {
  const guard = () => { if (broken.on) throw new Error('denied') }
  // 只做到這裡用得到的部分：transaction 一筆一筆照順序做完，中間不會插進別人的
  let queue: Promise<unknown> = Promise.resolve()
  const createStore = () => (_mode: string, cb: (s: unknown) => unknown) => {
    guard()
    const job = queue.then(() => {
      const todo: (() => void)[] = []
      const ask = (read: () => unknown) => { const r: { result?: unknown; onsuccess?: () => void } = {}; todo.push(() => { r.result = read(); r.onsuccess?.() }); return r }
      const s = { transaction: null, get: (k: string) => ask(() => structuredClone(db.get(k))), getAllKeys: () => ask(() => [...db.keys()]), put: (v: unknown, k: string) => { db.set(k, structuredClone(v)) }, delete: (k: string) => { db.delete(k) } }
      cb(s)
      while (todo.length) todo.shift()!()
    })
    queue = job.catch(() => {})
    return job
  }
  return {
    promisifyRequest: async () => {},
    get: async (k: string) => { guard(); return structuredClone(db.get(k)) },
    set: async (k: string, v: unknown) => { guard(); db.set(k, structuredClone(v)) },
    del: async (k: string) => { guard(); db.delete(k) },
    delMany: async (ks: string[]) => { guard(); ks.forEach((k) => db.delete(k)) },
    getMany: async (ks: string[]) => { guard(); return ks.map((k) => structuredClone(db.get(k))) },
    keys: async () => { guard(); return [...db.keys()] },
    createStore,
  }
}
