import path from 'node:path'
import {pathToFileURL, fileURLToPath} from 'node:url'

function resolveFile(value,cwd) {
  if (!value || /[\0\r\n]/.test(value)) return
  const windows = /^[a-z]:[\\/]/i.test(value) || /^[a-z]:[\\/]/i.test(cwd ?? '')
  const api = windows ? path.win32 : path.posix
  if (!api.isAbsolute(value) && !api.isAbsolute(cwd ?? '')) return
  const address = api.isAbsolute(value) ? api.normalize(value) : api.resolve(cwd,value)
  if (windows && !/^[a-z]:\\/i.test(address)) return
  return {address,name:api.basename(address),url:pathToFileURL(address,{windows}).href}
}
function code(text) {
  const fence = '`'.repeat(1+Math.max(0,...(text.match(/`+/g) ?? []).map(x=>x.length)))
  return `${fence} ${text} ${fence}`
}
function entry(file,name) {
  const label = (name || file.name).replace(/[\r\n]/g,' ').replace(/[\\[\]*_`<>]/g,'\\$&')
  return file ? `- [${label}](<${file.url}>) — ${code(file.address)}` : `- ${label}（无本地地址）`
}
export function attachmentsFor(blocks,service) {
  const lines = []
  for (const {type,attachment,injected} of blocks) {
    if (injected || !attachment || !['file','image'].includes(type)) continue
    let file
    try {
      file = resolveFile(type==='file' ? service?.fileHostPath(attachment) : service?.imageHostPath(attachment))
    } catch { /* Older storage references can be unavailable after migration. */ }
    lines.push(entry(file,attachment.name || (type==='file'?'附件':'图片')))
  }
  return lines.length ? '**附件（DSH 副本）**\n\n'+lines.join('\n') : ''
}
export function turnFiles() {
  const files = new Map()
  function add(value,cwd,presented) {
    const file = resolveFile(value,cwd)
    if (file) files.set(file.url,{file,presented:presented || files.get(file.url)?.presented})
  }
  return {
    present(items,cwd) { for (const item of items) if (typeof item.path==='string') add(item.path,cwd,true) },
    links(body,cwd) {
      // Only explicit local Markdown links in prose, never paths from tool arguments.
      let fence
      for (const line of body.split('\n')) {
        const marker = line.match(/^ {0,3}(`{3,}|~{3,})/u)?.[1]
        if (marker) {
          if (!fence) fence=marker
          else if (marker.startsWith(fence)) fence=undefined
          continue
        }
        if (fence || /^(?:    |\t)/.test(line)) continue
        for (const match of line.replace(/`[^`]*`/g,'').matchAll(/\[[^\]]*\]\((?:<([^>]+)>|([^\s()]+))\)/g)) {
          let value=(match[1] ?? match[2]).split('#')[0]
          try {
            if (/^file:\/\/\//i.test(value)) value=fileURLToPath(value,{windows:/^file:\/\/\/[a-z]:/i.test(value)})
            else if (/^[a-z][\w+.-]*:/i.test(value) && !/^[a-z]:[\\/]/i.test(value)) continue
            else value=decodeURIComponent(value)
          } catch { continue }
          if (/^[\\/]{2}/.test(value) || !path.win32.extname(value)) continue
          add(value,cwd,false)
        }
      }
    },
    sections(formatLabel) {
      const out=[]
      for (const flag of [true,false]) {
        const lines=[...files.values()].filter(x=>!!x.presented===flag).map(x=>entry(x.file))
        if (lines.length) out.push(formatLabel(flag?'交付文件':'正文引用的本地文件')+'\n\n'+lines.join('\n'))
      }
      return out
    }
  }
}
