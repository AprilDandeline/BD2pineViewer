'use strict'
// Build once per stage, skin and tool. The frame loop updates only the current cue.
const DatingMoves=(()=>{
  const R=DatingRules
  const name=p=>p.badge||String(p.num)
  const times=n=>n>1?' ×'+n:''
  const seconds=n=>+n.toFixed(2)+'s'
  const signed=n=>n>0?'+'+n:String(n)
  function step(p,s,last){
    const hold=p.hold?seconds(p.hold):''
    let text=(p.action?tr('拖 ','Drag '):hold?tr('按住 ','Hold '):tr('点 ','Tap '))+name(p)
    if(p.action){
      if(s.ring&&p.dest?.length>1)text+=tr(' 到环 ',' to ring ')+s.ring
      else if(p.dest?.length===1)text+=tr(' 入环',' to ring')
      else if(p.dest?.length)text+=tr(' 沿箭头',' along arrow')
    }
    if(hold)text+=(p.action?tr(' 保持 ',' hold '):' ')+hold
    const variant=s.hits>1&&(p.extraMix||p.random)
    const hits=variant?1:s.hits||(last&&R.rapid(p)?(p.target?p.count:Math.min(p.count,p.mix.length)):1)
    if(variant)text+=tr(' 变体 ',' v')+s.hits
    else text+=times(hits)
    return {p,s,text,hits}
  }
  function build(c){
    const points=c.pts.filter(p=>p.tool===c.tool)
    const byKey=new Map(points.map(p=>[p.key,p])),rows=[],singles=[]
    const paths=c.graph?.paths
    const gauge=c.g.gauge
    const fallback=new Map()
    if(!paths){
      const path=(R.route(c)||[]).map(num=>points.find(p=>p.num===num))
      if(path.length>1&&path.every(Boolean)){
        fallback.set(path.at(-1).key,path.map(p=>({key:p.key,num:p.num,
          hits:R.rapid(p)?(p.target?p.count:Math.min(p.mix.length,p.count)):1,
          ring:c.id===21&&c.stage===1&&p.num===1?20:undefined})))
      }
    }
    for(const p of points){
      const path=(paths||fallback).get(p.key)
      const chain=path?.length>1
      const gated=gauge&&p.range&&(p.range[0]>gauge.range[0]||p.range[1]<gauge.range[1])
      const single=!chain&&!p.target&&!p.action&&!p.hold&&!R.rapid(p)&&!gated
      if(paths&&!path)continue
      if(!paths&&!path&&(c.hiddenSet.has(p.key)||single&&!c.live(p)))continue
      const seq=path||[{key:p.key,num:p.num}]
      if(!seq.every(s=>byKey.has(s.key)))continue
      const steps=seq.map((s,i)=>step(byKey.get(s.key),s,i===seq.length-1))
      const target=p.targetName||p.target
      const result=target?tr('阶段 ','Stage ')+target:''
      const notes=new Set()
      let delta=0
      for(const {p:q,s,hits} of steps){
        if(gauge&&q.range&&(q.range[0]>gauge.range[0]||q.range[1]<gauge.range[1]))
          notes.add(tr('进度 ','Gauge ')+[...new Set(q.range)].join('–'))
        if(hits>1&&q.reset)notes.add(tr('间隔 ≤ ','Gap ≤ ')+seconds(q.reset))
        if(q.window)notes.add(tr('接续窗口 ','Window ')+seconds(q.window))
        if(q.hold)delta+=q.successScore||0
        else delta+=q.scores?.[0]||0
      }
      if(gauge&&delta)notes.add(tr('预计 ','Est. ')+signed(delta))
      const kind=single?tr('点按','Tap'):p.target?tr('切换','Stage'):chain?tr('接续','Chain'):gated?tr('进度','Gauge'):
        p.hold?tr('保持','Hold'):p.action?tr('拖动','Drag'):tr('连点','Repeat')
      const title=steps.map(t=>t.text).concat(result||[]).join(' → ')
      const rank=p.target?0:gated?1:chain?2:3
      if(single&&p.mix.length>1&&new Set(p.mix).size>1)notes.add(new Set(p.mix).size+tr(' 种动作',' moves'))
      const row={key:p.key,steps,notes:[...notes],title,result,kind,rank,track:!!path&&!!paths}
      if(single)singles.push(row)
      else rows.push(row)
    }
    rows.sort((a,b)=>a.rank-b.rank||b.steps.length-a.steps.length||a.steps.at(-1).p.num-b.steps.at(-1).p.num)
    // Simple taps have their own compact controls. Show them as a move list
    // in stages that have no chains, gates or gesture instructions.
    const auto=rows.length?rows:singles
    if(c.source.program?.middle){
      for(const r of singles)if(!auto.includes(r))auto.push(r)
      for(const r of auto){
        const p=r.steps.at(-1).p
        if(!p.author)continue
        const names=[
          ['pull_modtool','衣物开合','Adjust'],['sumata','工具特写','Detail'],['undress_drag','进入扩展','Open extra'],
          ['anal_act1','透视入口','View entry'],['anal_xray','透视窗口','View window'],['anal_fullscreen','全屏操作','Anywhere'],
          ['anal_','准备','Prep'],['tear_trigger','特别场景','Special'],['beads','道具接续','Tool combo'],
          ['egg_','点按或拖入环','Tap or drop'],['point_sex_pull','侧边互动','Side'],['reset_tear','返回','Return']]
        const n=names.find(([key])=>p.key.includes(key))
        if(n)r.kind=tr(n[1],n[2])
        if(p.tap)r.notes.push(tr('轻点可单独播放','Tap to play'))
      }
    }
    const extra=typeof DatingAuthor!=='undefined'?DatingAuthor.lessons(c):[]
    const signature=r=>r.steps.map(t=>t.p.key+'@'+t.hits).join('>')
    const seen=new Set(extra.map(signature))
    return [...extra,...auto.filter(r=>!seen.has(signature(r)))]
  }
  function finished(c,row){
    if(!row||row.steps.length<2)return false
    const {p,hits}=row.steps.at(-1),a=c.playing
    return !p.target&&a?.point?.key===p.key&&!a.loop&&!a.scrub&&
      (hits===1||c.counters.get(p.key)?.hits>=hits)
  }
  function cue(c,row,live){
    const a=c.playing
    if(a?.lock||a?.sample)return R.guide(c)
    if(c.lesson&&row===c.lesson.row){
      const t=DatingAuthor.current(c)
      if(!t)return row.endHint||tr('路线完成 · ','Complete · ')+row.kind
      if(!R.inRange(c.value,t.p.range))return tr('进度条件 ','Gauge ')+t.p.range.join('–')
      const prefix=(c.lesson.i+1)+' / '+row.steps.length+'  ·  '
      const count=t.hits>1?'  '+c.lesson.n+'/'+t.hits:''
      if(live.has(t.p.key)&&DatingAuthor.ready(c)){
        const edge=live.get(t.p.key).edge
        return prefix+(edge?tr('边缘金圈 · ','Edge · '):c.waitingStep?tr('已等候 · ','Ready · '):'')+t.text+count
      }
      const time=(t.s.time||0)-(a?.offset||0)-(a?.entry.trackTime||0)
      if(time>.08&&a)return prefix+tr('约 ','~')+time.toFixed(1)+tr(' 秒后','s · ')+t.text
      return prefix+tr('等待亮起 · ','Wait · ')+t.text+tr('，可拖空白处找点',' · pan if needed')
    }
    if(!row){
      const gates=c.pts.filter(p=>p.tool===c.tool&&p.target&&R.inRange(c.value,p.range))
      if(gates.length>1&&c.graph)return tr('选择目标阶段，按表中顺序操作。','Choose a destination and follow the steps.')
      return R.guide(c)
    }
    if(finished(c,row))return tr('接续完成　','Complete  ')+row.steps.at(-1).text
    const {steps}=row
    const index=steps.findIndex(t=>t.p.key===a?.point?.key)
    if(index>=0&&index<steps.length-1){
      const next=steps[index+1]
      const time=c.graph?.edges.get(a.name)?.get(next.p.key)
      if(time!=null&&!live.has(next.p.key)&&time-a.entry.trackTime>.1)
        return tr('约 ','~')+(time-a.entry.trackTime).toFixed(1)+tr(' 秒后','s until ')+next.text
    }
    const next=steps.slice().reverse().find(t=>live.has(t.p.key))
    if(next){
      const {p,text,hits}=next
      const r=c.counters.get(p.key)
      const count=r&&hits>1&&performance.now()-r.at<=p.reset*1000&&r.hits<hits?'  ·  '+r.hits+'/'+hits:''
      return (live.get(p.key).edge?tr('点画面边缘的金圈　','Tap gold edge marker  '):tr('下一步　','Next  '))+text+count
    }
    const gate=steps.find(t=>!R.inRange(c.value,t.p.range))
    if(gate)return tr('先将进度调至 ','Set the gauge to ')+[...new Set(gate.p.range)].join('–')
    return tr('等待触点亮起，或平移画面查看。','Wait for the marker or pan to find it.')
  }
  function element(tag,cls,text){
    const el=document.createElement(tag)
    el.className=cls
    if(text)el.textContent=text
    return el
  }
  function mount(c,box,choose,preview,hover){
    const rows=build(c),buttons=new Map()
    const list=document.createDocumentFragment()
    for(const row of rows){
      const wrap=element('div','move-wrap')
      const el=element('button','move-row'+(row.steps.length===1?' short':''))
      el.type='button'
      el.dataset.route=row.key
      const heading=element('span','move-head')
      heading.append(element('b','',row.lesson||c.source.program?.middle?row.kind+(row.result&&!row.kind.includes('→')?' → '+row.result:''):row.result?tr('前往 ','To ')+row.result:row.kind))
      if(row.lesson)wrap.classList.add('authored')
      if(row.notes.length)heading.append(element('span','move-meta',row.notes.join(' · ')))
      const line=element('span','move-line')
      row.tokens=row.steps.map(({text},i)=>{
        if(i)line.append(element('span','move-arrow','→'))
        const token=element('span','move-step',text)
        line.append(token)
        return token
      })
      el.append(heading,line)
      if(row.track){
        el.setAttribute('aria-pressed','false')
        el.onclick=()=>choose(c.focus===row.key?null:row)
        el.onpointerenter=()=>hover(row)
        el.onpointerleave=()=>hover(null)
        el.onfocus=()=>hover(row)
        el.onblur=()=>hover(null)
      }
      else el.disabled=true
      el.title=[row.title,...row.notes,...row.steps.filter(t=>t.s.time>.1)
        .map(t=>tr('约 ','~')+seconds(t.s.time)+tr(' 后接 ',' until ')+t.text)].join('\n')
      el.setAttribute('aria-label',[row.title,...row.notes].join(' · '))
      row.button=el
      buttons.set(row.key,row)
      wrap.append(el)
      const parts=DatingPreview.plan(c,row)
      if(parts.length){
        const btn=element('button','move-play','')
        btn.type='button'
        const dur=parts.reduce((v,t)=>v+t.duration,0)
        btn.title=tr('试播 · ','Preview · ')+row.kind+' · '+dur.toFixed(1)+' s'
        btn.setAttribute('aria-label',btn.title)
        btn.onclick=()=>preview(parts,row)
        wrap.append(btn);row.playButton=btn
      }
      list.append(wrap)
    }
    box.replaceChildren(list)
    box.hidden=!rows.length
    box.scrollTop=0
    let last,previous,token
    function sync(active,busy,demo){
      const key=demo?demo.row?.key:c.focus||DatingMod.plan(c)?.at(-1)?.key
      const row=buttons.get(key)
      const live=new Map(active.map(p=>[p.key,p]))
      const locked=busy||!!c.playing?.lock
      if(locked!==last){
        for(const r of rows){if(r.track)r.button.disabled=locked;if(r.playButton)r.playButton.disabled=locked}
        last=locked
      }
      if(previous!==row){
        previous?.button.setAttribute('aria-pressed','false')
        previous?.button.classList.remove('tracked')
        row?.button.setAttribute('aria-pressed','true')
        row?.button.classList.add('tracked')
        previous=row
      }
      const i=demo?demo.item.step:c.lesson?c.lesson.i:row?.steps.findLastIndex(t=>live.has(t.p.key))
      const next=!demo&&!c.lesson&&finished(c,row)?null:row?.tokens[i]
      if(token!==next){
        token?.classList.remove('next')
        next?.classList.add('next')
        token=next
      }
      return demo?tr('试播中 · 不计分、不切阶段','Preview · score and stage unchanged'):cue(c,row,live)
    }
    return {rows,sync}
  }
  return {build,mount}
})()

