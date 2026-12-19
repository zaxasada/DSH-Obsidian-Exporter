// Mirror the Chinese labels and grouping rules in DSH Chat's process-activity and step-process.
const tools = new Map([
  ['read','已读取文件'], ['read_image','已读取图片'], ['grep','已搜索代码'], ['glob','已搜索代码'],
  ['write','已写入文件'], ['edit','修改了文件'], ['apply_patch','修改了文件'],
  ...['bash','pwsh','exec_command','write_stdin'].map(k=>[k,'执行了命令']),
  ['run_code','运行了代码'], ['web_search','已搜索网页'], ['web_fetch','已访问网页'],
  ['subagent','已协调子智能体'], ...['todo_write','create_goal','update_goal','get_goal'].map(k=>[k,'更新了计划']),
  ['ask_user_question','向用户提出了问题'], ['request_user_input','向用户提出了问题']
])
function label(name) {
  if (name.endsWith('_inspect')) return '已搜索代码'
  if (name.startsWith('terminal_')) return '执行了命令'
  if (name.startsWith('subagent_')) return '已协调子智能体'
  return tools.get(name) ?? '已调用工具'
}
function summary(counts) {
  const names = [...counts].sort((a,b)=>b[1]-a[1]).map(([name])=>name)
  if (names.length === 2) return names[0] + '并' + (names[0].startsWith('已') ? names[1].replace(/^已/,'') : names[1])
  return names.slice(0,3).join('，') + (names.length > 3 ? '等' : '')
}
const muted = s => `<span style="color:var(--text-muted, #888);font-size:0.9em">${s}</span>`
function duration(start,end) {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '已完成'
  const seconds = Math.max(1, Math.floor((end-start)/1000))
  return '已完成，用时 ' + (seconds>=3600 ? `${Math.floor(seconds/3600)}小时` : '') +
    (seconds>=60 ? `${Math.floor(seconds/60)%60}分` : '') + `${seconds%60}秒`
}
function retryLine({data,started}) {
  const max = data.mode === 'always' || !Number.isFinite(data.maxRetries) ? '∞' : data.maxRetries
  const seconds = Math.max(1,Math.ceil(data.delayMs/1000))
  return `${started ? '已重试模型请求' : '模型请求重试已取消'}（${Number(data.retry)}/${max}） · ${seconds}s`
}
const user = '### 👤 User', assistant = '### 🤖 Assistant'

import {attachmentsFor, turnFiles} from './files.js'

function transformText(markdown,turn,seq,options,state) {
  state.index ??= 0
  return markdown.split(/\r?\n/).map(line => {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (marker) {
      if (!state.fence) state.fence = {char:marker[1][0],length:marker[1].length}
      else if (marker[1][0] === state.fence.char && marker[1].length >= state.fence.length) state.fence = null
      return line
    }
    if (!state.fence && options.mathCompat) {
      if (/^\s*\\\[\s*$/.test(line) || /^\s*\\\]\s*$/.test(line)) {
        if (state.math || /^\s*\\\[\s*$/.test(line)) {
          state.math = !state.math
          return line.replace(/\\\[|\\\]/, '$$$$')
        }
      }
      if (!state.math) {
        line = line.replace(/(`+)(.*?)\1|\\\((.+?)\\\)/g, (match, ticks, code, math) =>
          ticks ? match : `$${math}$`)
      }
    }
    const heading = line.match(/^( {0,3})(#{1,3})\s+(\S.*)$/)
    if (!options.blockLinks || state.fence || !heading) return line
    const headingText = heading[3].trim().replace(/\s+#+\s*$/, '')
    const anchor = `dsh-heading-${turn}-${seq}-${state.index++}`
    return `${line}\n\n[[#${headingText}|↗]] ^${anchor}`
  }).join('\n')
}

export function timeline(start, options) {
  const files = turnFiles()
  const rows = [], calls = new Set(), counts = new Map(), retries = new Map()
  let reasoning = false
  function flush() {
    if (counts.size || reasoning) rows.push({activity:counts.size ? summary(counts) : '已完成分析'})
    counts.clear(); reasoning = false
  }
  function call(id,name) {
    if (!name || typeof name !== 'string' || (id && calls.has(id))) return
    if (id) calls.add(id)
    const key = label(name)
    counts.set(key,(counts.get(key) ?? 0)+1)
  }
  function body(role,content=[],cwd,seq) {
    const blocks = content.filter(b=>b.type==='text' && !b.injected && typeof b.text==='string')
    const text = blocks.map(b=>b.text).join('').trimEnd()
    if (role === assistant) files.links(text,cwd)
    const attachments = attachmentsFor(content,options.attachments)
    const value = [text,attachments].filter(Boolean).join('\n\n')
    if (!value.trim() && role !== user) return
    flush(); rows.push({role,value,blocks:role===assistant ? blocks : undefined,headingState:role===assistant ? {fence:null,math:false} : undefined,attachments,seq})
  }
  return {
    add({type,data,seq},cwd) {
      if (type === 'working-directory/change') return
      if (data.turn != null && data.turn !== start.data.turn) return
      if (type === 'user/message' && data.source?.kind === 'user' && !data.injected) body(user,data.content,cwd,seq)
      if (type === 'assistant/message') {
        const blocks = data.message?.content ?? []
        if (options.activity && blocks.some(b=>b.type==='reasoning' && b.text?.trim())) reasoning = true
        body(assistant,blocks,cwd,seq)
        if (!options.activity) return
        for (const b of blocks) if (b.type==='tool-call') call(b.id,b.name)
      }
      if (type === 'deliverables/presented') files.present(data.files,cwd)
      if (options.activity && type === 'tool/call') call(data.callId,data.name)
      if (type === 'llm/retry') {
        const key = data.retryId ?? seq
        let row = retries.get(key)
        if (!row) { flush(); row = {}; retries.set(key,row); rows.push(row) }
        row.data = data; row.started = false
      }
      if (type === 'llm/retry-started') {
        const row = retries.get(data.retryId)
        if (row && row.data.retry === data.retry) row.started = true
      }
    },
    finish(end,note) {
      flush()
      const fileSections = files.sections(muted)
      if (!rows.length && !note && !fileSections.length) return ''
      const out = []
      let role, first = true
      function select(next) {
        if (role !== next) out.push(next)
        role = next
        if (first && role === assistant) {
          first = false
          if (options.duration && end.data.reason?.kind === 'completed') out.push(muted(duration(start.time,end.time)))
        }
      }
      for (const row of rows) {
        if (row.data && !options.retries) continue
        select(row.role ?? assistant)
        if (row.data) out.push(muted(retryLine(row)))
        else if (row.activity) out.push(muted(row.activity))
        else if (row.value) {
          if (row.blocks?.length) {
            for (const block of row.blocks) {
              const value = transformText(block.text.trimEnd(),start.data.turn,row.seq,options,row.headingState)
              if (value) out.push(value)
            }
            if (row.attachments) out.push(row.attachments)
          } else out.push(row.value)
        }
      }
      select(assistant)
      out.push(...fileSections)
      if (note) out.push(note)
      return out.join('\n\n')
    }
  }
}
