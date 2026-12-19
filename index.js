import {fileURLToPath} from 'node:url'
import {openStore} from './exporter.js'

export const name = 'dsh-obsidian-exporter'
export const inject = ['connection', 'sessionQuery', 'attachments']

export function controller(store, query, delay = 650) {
  const pending = new Map(), reports = new Map()
  let queue = Promise.resolve(), closed = false
  function schedule(fn) {
    const result = queue.then(fn)
    queue = result.catch(() => {})
    return result
  }
  function cancel() {
    for (const job of pending.values()) clearTimeout(job.timer)
    pending.clear()
  }
  async function save(id, expected) {
    const {events,session} = await query.readSession(id)
    if (expected && !events.some(e => e.type === 'turn/end' && e.seq === expected.seq)) throw new Error('会话记录尚未同步')
    return store.export(id, events, session?.cwd ?? session?.header?.cwd)
  }
  function onEvent(session, event) {
    if (closed || !store.settings.enabled || event.type !== 'turn/end' || session.header.delegationDepth > 0) return
    const id = session.id
    const prior = pending.get(id)
    clearTimeout(prior?.timer)
    const job = {seq:event.seq, seqs:prior?.seqs ?? new Set()}
    job.seqs.add(event.seq)
    pending.set(id, job)
    job.timer = setTimeout(() => schedule(async () => {
      if (pending.get(id) !== job) return
      const report = reports.get(id) ?? {done:new Set()}
      try {
        const {ends} = await save(id, job)
        for (const seq of job.seqs) if (ends.has(seq)) report.done.add(seq)
        delete report.error
      } catch (err) { report.error = {seq:job.seq, message:err.message} }
      if (pending.get(id) === job) pending.delete(id)
      reports.delete(id)
      reports.set(id, report)
      if (reports.size > 200) reports.delete(reports.keys().next().value)
    }), delay)
  }
  async function request({action, id, settings}) {
    if (closed) throw new Error('插件已关闭')
    if (action === 'get') return store.settings
    if (action === 'configure') return schedule(async () => {
      const old = store.settings
      await store.configure(settings)
      if (!store.settings.enabled || old.folder !== store.settings.folder) { cancel(); reports.clear() }
      return store.settings
    })
    if (!id || typeof id !== 'string' || id.length > 512) throw new Error('请选择会话')
    if (action === 'export') return schedule(async () => {
      const {file} = await save(id)
      const report = reports.get(id)
      if (report) delete report.error
      return {file}
    })
    if (action === 'status') {
      const report = reports.get(id)
      return { pending:pending.has(id), done:[...report?.done ?? []], error:report?.error }
    }
    throw new Error('不支持的操作')
  }
  return { request, onEvent, close() { closed = true; cancel(); return queue } }
}

export async function apply(ctx) {
  const store = await openStore(fileURLToPath(new URL('./.local/', import.meta.url)), ctx.attachments)
  const service = controller(store, ctx.sessionQuery)
  ctx.effect(() => () => service.close(), 'obsidian export queue')
  ctx.on('session/event', service.onEvent)
  ctx.connection.fetch.register({
    path:'/api/dsh-obsidian-exporter', methods:['POST'], requestBody:'buffered',
    async fetch(req) {
      const headers = {'cache-control':'no-store'}
      try {
        if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new Error('需要 JSON 请求')
        return Response.json(await service.request(await req.json()), {headers})
      } catch (err) { return Response.json({errorMessage:err.message}, {status:400, headers}) }
    }
  })
}
