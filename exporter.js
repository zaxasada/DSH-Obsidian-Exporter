import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile, link, lstat, realpath } from 'node:fs/promises'
import path from 'node:path'

const hash = value => createHash('sha256').update(value).digest('hex')
const escapeHTML = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
import { timeline } from './timeline.js'

export function fileStem(title, id) {
  let name = (title?.trim() || `未命名会话-${id.slice(0, 8)}`).normalize('NFC')
    .replace(/[\\/:*?"<>|#^[\]\x00-\x1f\x7f]/gu, '-')
  while (Buffer.byteLength(name) > 195) name = Array.from(name).slice(0, 190).slice(0, -1).join('')
  name = name.replace(/[. ]+$/u, '') || `未命名会话-${hash(id).slice(0, 8)}`
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(\.|$)/iu.test(name)) name = '_' + name
  return name
}

function exception(reason) {
  const kind = reason?.kind ?? 'unknown'
  if (kind === 'completed') return ''
  const stop = ['aborted', 'stopped', 'interrupted'].includes(kind)
  const label = { blocked: '已阻止', 'max-tokens': '已达输出上限', forked: '会话已分叉', unknown: '未知终态' }[kind] ?? kind
  const detail = reason?.error?.message || reason?.message || (typeof reason?.error === 'string' ? reason.error : '')
  const line = stop ? '[已停止]' : ['error', 'failed'].includes(kind) ? `[处理失败] 报错：${detail || reason?.error?.code || '未知错误'}` : `[${label}] ${detail}`
  return `<p style="font-family: 'Courier New', Consolas, monospace; color: ${stop ? '#888' : '#d9534f'}; font-style: italic;">${escapeHTML(line.trim()).replace(/\r?\n/g, '<br>')}</p>`
}

const defaults = {activity:false,retries:false,duration:true,blockLinks:false,turnLinks:true,mathCompat:true,editedNotePolicy:'separate'}
function timestamp(ms) {
  if (!Number.isFinite(ms)) return ''
  const date = new Date(ms)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = n=>String(n).padStart(2,'0')
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}
export function render(events, id, settings={}) {
  const options = {...defaults,...settings}
  let title, turn, cwd = options.cwd
  const sections = [], ends = new Set()
  for (const event of events) {
    const {type, data, seq} = event
    if (type === 'session/title') title = data.title
    if (type === 'working-directory/change') cwd=data.cwd
    if (type === 'turn/start') turn = {number:data.turn, time:timestamp(event.time), log:timeline(event,options)}
    if (!turn) continue
    if (type === 'turn/end' && data.turn === turn.number) {
      const body = turn.log.finish(event, exception(data.reason))
      if (body) {
        const anchor = `dsh-${hash(`${id}:${seq}`).slice(0,16)}`
        sections.push({body,anchor,time:turn.time})
        ends.add(seq)
      }
      turn = undefined
    } else turn.log.add(event,cwd)
  }
  if (!sections.length) throw new Error('还没有可导出的已结束轮次')
  title = title?.trim().replace(/[\r\n]+/g, ' ') || `未命名会话-${id.slice(0, 8)}`
  function turnText(name, section, number) {
    const {body,anchor,time} = section
    const label = `第 ${number} 轮`
    const heading = `对话 ${label}`
    const stamp = time ? `🕒 ${time}` : label
    const linkedBody = options.blockLinks ? body.replace(/\[\[#([^\]]+)\|([^\]]+)\]\] \^(dsh-heading-[\w-]+)/g, (_,heading,label,id) => `[[${name}#${heading}|${label}]] ^${id}`) : body
    const turnLink = options.turnLinks ? `\n\n[[${name}#${heading}|↗ ${label}]]` : ''
    return `## ${heading}\n\n${stamp} ^${anchor}\n\n${linkedBody}${turnLink}`
  }
  function forNote(name, offset=0) {
    return `# ${title}\n\n${sections.map((section,i) => turnText(name,section,offset+i+1)).join('\n\n---\n\n')}\n`
  }
  function appendForNote(name, existing) {
    const previous = new Set([...existing.matchAll(/\^(dsh-[a-f0-9]{16})/g)].map(match => match[1]))
    const pending = sections.filter(section => !previous.has(section.anchor))
    if (!pending.length) return existing
    const numbers = [...existing.matchAll(/^## 对话 第 (\d+) 轮$/gm)].map(match => Number(match[1]))
    const offset = numbers.length ? Math.max(...numbers) : 0
    const addition = pending.map((section,i) => turnText(name,section,offset+i+1)).join('\n\n---\n\n')
    return existing.replace(/\s*$/u,'') + '\n\n---\n\n' + addition + '\n'
  }
  return { title, ends, forNote, appendForNote, get markdown() { return forNote(fileStem(title,id)) } }
}

export function validate(settings) {
  if (typeof settings?.enabled !== 'boolean' || typeof settings.folder !== 'string') throw new Error('配置无效')
  const folder = settings.folder.trim()
  if ((settings.enabled || folder) && (!path.isAbsolute(folder) || folder.includes('\0') ||
    (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(folder)))) throw new Error('请输入本地绝对目录路径')
  const result = { enabled: settings.enabled, folder }
  for (const [key,value] of Object.entries(defaults)) {
    if (key === 'editedNotePolicy') continue
    if (settings[key] !== undefined && typeof settings[key] !== 'boolean') throw new Error('导出开关配置无效')
    result[key] = settings[key] ?? value
  }
  const policy = settings.editedNotePolicy ?? defaults.editedNotePolicy
  if (!['separate','overwrite'].includes(policy)) throw new Error('已修改笔记处理方式无效')
  result.editedNotePolicy = policy
  return result
}

// Stage in the destination directory. A first write must never replace another note.
async function publish(file, body, fresh = false) {
  const tmp = path.join(path.dirname(file), `.dsh-${randomUUID()}.tmp`)
  try {
    await writeFile(tmp, body, {flag:'wx', mode:0o600, flush:true})
    if (!fresh) return await rename(tmp, file)
    try { await link(tmp, file) } catch (err) {
      if (!['EPERM', 'ENOTSUP', 'EXDEV', 'ENOSYS'].includes(err.code)) throw err
      await writeFile(file, body, {flag:'wx', mode:0o600, flush:true})
    }
  } finally { await unlink(tmp).catch(() => {}) }
}

// Include the path from the nearest Obsidian vault, so duplicate basenames resolve unambiguously.
async function notePrefix(dir) {
  for (let parent=dir;;parent=path.dirname(parent)) {
    try {
      if ((await lstat(path.join(parent,'.obsidian'))).isDirectory()) {
        const relative = path.relative(parent,dir).split(path.sep).join('/')
        return relative && !/[#^|\[\]]/.test(relative) ? relative+'/' : ''
      }
    } catch { /* No accessible vault marker here. */ }
    if (parent===path.dirname(parent)) return ''
  }
}

export async function openStore(root,attachments) {
  const file = path.join(root, 'state.json')
  let state = { settings: {enabled:false, folder:'',...defaults}, notes: {} }
  try {
    state = JSON.parse(await readFile(file, 'utf8'))
    state.settings = validate(state.settings)
  } catch (err) { if (err.code !== 'ENOENT') throw err }
  async function commit(next) {
    await mkdir(root, {recursive:true})
    await publish(file, JSON.stringify(next, null, 2))
    state = next
  }
  return {
    get settings() { return state.settings },
    configure: input => commit({...state, settings:validate(input)}),
    async export(id, events, cwd) {
      const {folder} = state.settings
      if (!folder) throw new Error('请先设置并保存 MD 存放目录')
      const {title, forNote, appendForNote, ends} = render(events, id,{...state.settings,attachments,cwd})
      await mkdir(folder, {recursive:true})
      const dir = await realpath(folder)
      const prefix = await notePrefix(dir)
      const stem = fileStem(title, id)
      const key = hash(JSON.stringify([dir, id, title]))
      const record = state.notes[key]
      let result, markdown
      if (record && path.basename(record.name) === record.name && record.name.endsWith('.md') && !/[#^\[\]]/.test(record.name)) {
        const previous = path.join(dir, record.name)
        try {
          if ((await lstat(previous)).isFile()) {
            const unchanged = hash(await readFile(previous)) === record.digest
            if (unchanged) {
              markdown = forNote(prefix+path.basename(previous,'.md'))
              await publish(previous, markdown)
              result = previous
            } else if (state.settings.editedNotePolicy === 'overwrite') {
              const existing = await readFile(previous, 'utf8')
              markdown = appendForNote(prefix+path.basename(previous,'.md'), existing)
              await publish(previous, markdown)
              result = previous
            }
          }
        } catch (err) { if (err.code !== 'ENOENT') throw err }
      }
      // Preserve foreign notes, renamed sessions and manual edits in the vault.
      for (let n = 0; !result && n < 1000; n++) {
        const target = path.join(dir, `${stem}${n ? ` (${n + 1})` : ''}.md`)
        markdown = forNote(prefix+path.basename(target,'.md'))
        try { await publish(target, markdown, true); result = target }
        catch (err) { if (err.code !== 'EEXIST') throw err }
      }
      if (!result) throw new Error('同名笔记过多，请更换会话标题')
      await commit({...state, notes:{...state.notes, [key]:{name:path.basename(result), digest:hash(markdown)}}})
      return {file:result, ends}
    }
  }
}
