window.__ModuleLoader__.load({
  id: 'dsh-obsidian-exporter',
  factory(require) {
    const {createElement:h, Fragment, useState, useEffect, useRef, useId} = require('react')
    const ns = 'dshObsidianExporter'
    const zh = {title:'Obsidian 导出', auto:'自动导出', hint:'开启并保存后，所有主会话都会在每轮结束时同步。', folder:'MD 存放目录', save:'保存设置', saved:'设置已保存', now:'立即导出当前会话', both:'保存并导出当前会话', busy:'处理中…', done:'已导出', failed:'导出失败', unavailable:'无法连接导出插件', close:'关闭', retry:'重试'}
    const en = {title:'Obsidian export', auto:'Automatic export', hint:'Enable and save to sync all top-level sessions after each turn.', folder:'Markdown folder', save:'Save settings', saved:'Settings saved', now:'Export current session', both:'Save and export session', busy:'Working…', done:'Exported', failed:'Export failed', unavailable:'Exporter unavailable', close:'Close', retry:'Retry'}
    Object.assign(zh,{content:'导出内容',scope:'同时适用于手动和自动导出',activity:'工具操作摘要',retries:'模型重试记录',duration:'每轮对话用时',blockLinks:'文本块跳转链接',turnLinks:'轮次跳转链接',mathCompat:'数学公式兼容',mathInfo:'当前 DSH 渲染版本并非标准 Markdown，与 Obsidian 不完全兼容；本插件仅针对部分兼容问题做了处理。',editedNote:'遇到已修改的笔记',editedOverwrite:'继续在已修改的笔记中导出新轮次',editedSeparate:'保留修改版，另写新笔记'})
    Object.assign(en,{content:'Export content',scope:'Applies to manual and automatic exports',activity:'Tool activity',retries:'Model retries',duration:'Turn duration',blockLinks:'Text block links',turnLinks:'Turn links',mathCompat:'Math compatibility',mathInfo:'The current DSH renderer does not produce standard Markdown and is not fully compatible with Obsidian. This plugin handles only some compatibility issues.',editedNote:'When a note has been edited',editedOverwrite:'Continue exporting new turns into the edited note',editedSeparate:'Keep the edited copy and write a separate note'})
    const css = `
    .dsoe-panel fieldset{min-width:0;padding:0;border:none;margin:0}
    .dsoe-panel legend{font-weight:600;padding:0}
    .dsoe-panel button.option{width:100%;padding:6px 0;justify-content:space-between;text-align:left}
    .dsoe-panel .option .switch{display:flex;flex-shrink:0;box-sizing:border-box}
    .dsoe-panel .option[aria-checked=true] .switch{background:var(--dsw-alias-state-business-primary);justify-content:end}
    .dsoe-button,.dsoe-panel button,.dsoe-panel input{font:inherit;color:inherit;border:0;background:transparent;box-sizing:border-box;border-radius:8px;padding:6px 9px}
    .dsoe-button,.dsoe-panel button{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px}
    .dsoe-button{color:var(--dsw-alias-label-secondary);padding:6px;font-size:13px;white-space:nowrap;flex-shrink:0}
    .dsoe-button:hover,.dsoe-panel button:hover{background:var(--dsw-alias-interactive-bg-hover)}
    .dsoe-panel{position:fixed;inset:auto;margin:0;width:min(340px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;box-sizing:border-box;padding:15px 16px;border-radius:16px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);box-shadow:0 8px 32px var(--dsw-alias-bg-mask-2);font:inherit;font-size:13px;line-height:1.5;text-align:left;white-space:normal}
    .dsoe-panel:popover-open{display:grid;gap:12px}
    .dsoe-panel .row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
    .dsoe-panel strong{font-size:15px;font-weight:600}
    .dsoe-panel .small{font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
    .dsoe-panel .recommend{font-size:11px;font-weight:400;color:var(--dsw-alias-label-secondary)}
    .dsoe-panel .info{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;margin-left:6px;border:1px solid currentColor;border-radius:50%;font-size:10px;font-weight:600;line-height:1;vertical-align:middle;cursor:help}
    .dsoe-panel .info-tip{position:absolute;z-index:1;display:none;width:min(260px,calc(100vw - 64px));padding:8px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);box-shadow:0 4px 16px var(--dsw-alias-bg-mask-2);white-space:normal;font-size:12px;font-weight:400}
    .dsoe-panel .info:hover+.info-tip,.dsoe-panel .info:focus+.info-tip{display:block}
    .dsoe-panel .select{width:100%;margin-top:6px;padding:9px 10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);text-align:left}
    .dsoe-panel .select option{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
    .dsoe-panel input{display:block;width:100%;padding:9px 10px;margin-top:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);user-select:text}
    .dsoe-panel .primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted)}
    .dsoe-panel .primary:hover{opacity:.9;background:var(--dsw-alias-button-primary-fill)}
    .dsoe-panel .switch{background:var(--dsw-alias-state-idle-primary);width:34px;height:20px;padding:3px;border-radius:20px;justify-content:start}
    .dsoe-panel .switch[aria-checked=true]{background:var(--dsw-alias-state-business-primary);justify-content:end}
    .dsoe-panel .switch span{background:var(--dsw-alias-bg-base);border-radius:50%;width:14px;height:14px}
    .dsoe-panel :disabled{opacity:.55;cursor:default}
    .dsoe-panel :focus-visible,.dsoe-button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
    .dsoe-panel .error{color:var(--dsw-alias-state-error-primary)}
    @media(max-width:840px){.dsoe-button{font-size:12px;padding:4px;gap:3px}} @media(max-width:540px){.dsoe-button span{display:none}}`

    async function call(action, id, settings) {
      const response = await fetch('/api/dsh-obsidian-exporter', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action,id,settings})})
      const result = await response.json()
      if (!response.ok) throw Error(result.errorMessage || `HTTP ${response.status}`)
      return result
    }

    // All mounted turn tails for one session share a single request and retry timer.
    const watchers = new Map()
    function refresh(id, delay = 40, retry = 0) {
      const group = watchers.get(id)
      if (!group) return
      clearTimeout(group.timer)
      const revision = ++group.revision
      group.timer = setTimeout(async () => {
        try {
          const state = await call('status', id)
          if (revision !== group.revision || watchers.get(id) !== group) return
          const done = new Set(state.done)
          for (const notify of group.listeners) notify(done, state.error)
          if (state.pending) refresh(id, 800)
        } catch {
          if (revision !== group.revision || watchers.get(id) !== group) return
          if (retry < 3) refresh(id, 500 * 2 ** retry, retry + 1)
          else for (const notify of group.listeners) notify(new Set())
        }
      }, delay)
    }
    function Tail({sessionId, turn, t}) {
      const seq = turn.end?.seq
      const [status, set] = useState(null)
      useEffect(() => {
        set(null)
        if (seq == null) return
        const group = watchers.get(sessionId) ?? {listeners:new Set(), revision:0}
        watchers.set(sessionId, group)
        const notify = (done, error) => set(done.has(seq) ? true : error?.seq === seq ? error.message : null)
        group.listeners.add(notify)
        refresh(sessionId)
        return () => {
          group.listeners.delete(notify)
          if (!group.listeners.size) { clearTimeout(group.timer); watchers.delete(sessionId) }
        }
      }, [sessionId, seq])
      if (!status) return null
      return h('span', {title:status === true ? undefined : status, style:{fontSize:12,color:status === true ? 'var(--dsw-alias-label-tertiary)' : 'var(--dsw-alias-state-error-primary)'}}, status === true ? `✓ ${t('done')}` : t('failed'))
    }

    function Header({sessionId, t}) {
      const trigger = useRef(), panel = useRef(), input = useRef(), generation = useRef(0)
      const uid = useId()
      const [draft, edit] = useState(null), [saved, remember] = useState(null)
      const [busy, wait] = useState(false), [notice, show] = useState(''), [error, fail] = useState('')
      const dirty = draft && Object.keys(draft).some(key => draft[key] !== saved?.[key])
      function place() {
        const box = trigger.current.getBoundingClientRect(), el = panel.current
        el.style.left = Math.max(12, Math.min(innerWidth - el.offsetWidth - 12, box.right - el.offsetWidth)) + 'px'
        el.style.top = Math.max(12, Math.min(innerHeight - el.offsetHeight - 12, box.bottom + 6)) + 'px'
      }
      useEffect(() => {
        const el = panel.current
        const observer = new ResizeObserver(() => { if (el.matches(':popover-open')) place() })
        observer.observe(el)
        window.addEventListener('resize', place)
        return () => { generation.current++; observer.disconnect(); window.removeEventListener('resize', place); el.hidePopover() }
      }, [sessionId])
      async function run(action) {
        const rev = ++generation.current
        wait(true); fail(''); show('')
        try {
          if (action === 'get' || dirty) {
            const data = await call(action === 'get' ? 'get' : 'configure', sessionId, draft)
            if (rev !== generation.current) return
            remember(data); edit(data)
            if (action === 'get') requestAnimationFrame(() => input.current?.focus())
            else { show(t('saved')); for (const id of watchers.keys()) refresh(id) }
          }
          if (action === 'export') {
            const result = await call('export', sessionId)
            refresh(sessionId)
            if (rev === generation.current) show(`${t('done')} · ${result.file}`)
          }
        } catch (e) { if (rev === generation.current) fail(e.message || t('unavailable')) }
        finally { if (rev === generation.current) wait(false) }
      }
      function open() {
        if (panel.current.matches(':popover-open')) return panel.current.hidePopover()
        edit(null); panel.current.showPopover({source:trigger.current}); place(); run('get')
      }
      function update(change) { edit({...draft, ...change}); fail(''); show('') }
      return h(Fragment, null, h('style', null, css),
        h('button', {className:'dsoe-button', ref:trigger, type:'button', title:t('title'), 'aria-label':t('title'), 'aria-haspopup':'dialog', 'aria-controls':uid, onClick:open},
          h('svg',{width:17,height:17,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:'M10 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v4M7 8h7M7 12h3m7 0v9m-4-4 4 4 4-4'})),h('span',null,'Obsidian')),
        h('div',{id:uid, ref:panel, className:'dsoe-panel', popover:'auto', role:'dialog','aria-label':t('title')},
          h('div',{className:'row'},h('strong',null,t('title')),h('button',{type:'button','aria-label':t('close'), onClick:()=>{panel.current.hidePopover();trigger.current.focus()}},'×')),
          draft && h(Fragment,null,
            h('div',null,h('div',{className:'row'}, t('auto'),h('button',{type:'button',className:'switch',disabled:busy,role:'switch','aria-label':t('auto'),'aria-checked':draft.enabled,onClick:()=>update({enabled:!draft.enabled})},h('span'))),
              h('div',{className:'small'},t('hint'))),
            h('label', null,t('folder'),h('input',{ref:input,disabled:busy,value:draft.folder,placeholder:'D:\\Obsidian\\DSH',spellCheck:false,onChange:e=>update({folder:e.target.value}),onKeyDown:e=>{if(e.key==='Enter' && !e.nativeEvent.isComposing && dirty) run('save')}})),
            h('fieldset',null,h('legend',null,t('content')),h('div',{className:'small'},t('scope')),
              ...['activity','retries','duration','blockLinks','turnLinks','mathCompat'].map(key=>h('button',{key,type:'button',className:'option',disabled:busy,role:'switch','aria-checked':draft[key],onClick:()=>update({[key]:!draft[key]})},
                h('span',null,t(key),key==='mathCompat' && h(Fragment,null,h('small',{className:'recommend'},' · 推荐'),h('span',{className:'info',tabIndex:0,role:'img','aria-label':t('mathInfo'),title:t('mathInfo')},'i'))),h('span',{className:'switch','aria-hidden':true},h('span')))),
              h('div',null,h('label',{htmlFor:`${uid}-edited-policy`},t('editedNote')),h('select',{id:`${uid}-edited-policy`,className:'select',disabled:busy,value:draft.editedNotePolicy,onChange:e=>update({editedNotePolicy:e.target.value})},h('option',{value:'separate'},t('editedSeparate')),h('option',{value:'overwrite'},t('editedOverwrite'))))),
            h('div',{className:'row'},h('button',{type:'button',disabled:busy || !dirty,onClick:()=>run('save')},t('save')),
              h('button',{type:'button',className:'primary',disabled:busy || !sessionId || !draft.folder.trim(),onClick:()=>run('export')},t(dirty?'both':'now')))),
          (busy || notice) && h('div',{className:'small',role:'status'},busy?t('busy'):notice),
          error && h('div',{className:'small error',role:'alert'},error),
          !draft && !busy && h('button',{type:'button',onClick:()=>run('get')},t('retry'))))
    }
    return {inject:['slots','locale'],apply(ctx) {
      ctx.effect(() => ctx.locale.register(ns, {zh,en}), 'obsidian translations')
      for (const [name, component] of [['conversation.session.header.actions',Header],['conversation.chat.turnTail',Tail]]) {
        ctx.slots.inject(name, () => ctx.slots.register({name, id:'dsh-obsidian-exporter', locale:ns, order:42}, component))
      }
    }}
  }
})
