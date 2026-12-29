'use strict'
// Pure routing and input logic. Times for gestures use the pointer clock in ms.
// Scene time (seconds) controls visibility windows, automatic score and animations.
const DatingRules = (() => {
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
  const inRange=(x,r)=>!r || x>=r[0] && x<=r[1]
  const choice=(list,i=0)=>(list?.[i] || list?.[0] || '').trim()
  const motion=(p,i=0)=>choice(p.motions,i) || p.motion?.trim() || ''
  const rapid=p=>p.count>1 && !p.scores
  const partStart={22:2,23:3,24:5}
  const part=(id,k)=>partStart[id] ? (k<partStart[id]?1:2) : 0
  function identify(url){
    const name=decodeURIComponent(url.split('/').pop())
    const m=/^illust_dating(\d+)(?:_([a-z0-9_-]+))?\.(skel|json)$/i.exec(name)
    return m && DatingCatalog[+m[1]] ? {id:+m[1],name,suffix:m[2],ext:m[3]} : null
  }
  function step(p,previous,now,held=false,i=0){
    const streak=p.count>1 && previous && now-previous.at<=1000*(p.reset??1) ? previous.hits : 0
    const hits=p.count>1 ? Math.min(streak+1,p.count) : 1
    const sequence=(previous?.sequence||0)+1
    const index=p.random ? Math.floor(Math.random()*p.mix.length)
      : p.count>1 ? hits-1 : (sequence-1)%Math.max(1,p.mix.length)
    const target=p.target && (!p.count || hits>=p.count) && (!p.hold || held) ? p.target : 0
    let clip=target ? motion(p,i) : (p.mix[index]||p.stop||'').trim()
    if(!target && p.hold) clip=choice(held?p.success:p.fail,i) || (p.action?p.mix[1]:'') || clip
    if(!target && p.action===1 && !p.hold) clip=p.mix[1]?.trim() || clip
    let score=p.scores?.[p.count>1?hits-1:0]||0
    if(p.hold && (p.successScore || p.failScore)) score=(held?p.successScore:p.failScore)||0
    return {at:now,sequence,hits,target,clip,score}
  }
  function endpoints(p,sk){
    return (p.dest||[]).map((d,index)=>{
      const b=sk.findBone(d.parent), [x,y]=d.pos
      if(!b && d.parent) return null
      return b ? {x:b.worldX+b.a*x+b.b*y,y:b.worldY+b.c*x+b.d*y,index,size:d.size}
               : {x,y,index,size:d.size}
    }).filter(Boolean)
  }
  function gesture(x,y,targets,p={},scale=1){
    const length=Math.hypot(x,y)
    // A free drag uses the Mod's scrub radius. A drop has its own visible
    // endpoint, which may be much closer or capped by the viewport.
    if(!targets.length){
      const span=p.author&&p.radius?Math.max(12,p.radius*scale):65
      return {hit:length>=12,i:0,progress:Math.min(1,length/span)}
    }
    const box=p.author&&p.radius&&targets.length===1&&p.dest?.[0]?.size
    let best={hit:false,i:0,progress:0},cost=Infinity
    for(const t of targets){
      const len=Math.max(1,Math.hypot(t.dx,t.dy))
      const along=(x*t.dx+y*t.dy)/len
      const radius=clamp(t.slack||25,18,Math.max(19,Math.min(len*.5,46)))
      const distance=Math.hypot(x-t.dx,y-t.dy)
      let gap,span
      if(box){
        // Preserve the author's rectangular drop zone and minimum drag length.
        const rx=Math.max(15,box[0]*scale*.5),ry=Math.max(15,box[1]*scale*.5)
        const outside=(u,v)=>Math.hypot(Math.max(0,Math.abs(u)-rx),Math.max(0,Math.abs(v)-ry))
        const remaining=t.boxGap||outside
        gap=Math.max(12-length,remaining(x-t.dx,y-t.dy))
        span=Math.max(12,remaining(t.dx,t.dy))
      }else{
        gap=Math.max(distance-radius,len*.62-along)
        span=Math.max(len-radius,len*.62)
      }
      const hit=gap<=0
      // Finish at the first valid release, not at an unrelated travel distance.
      const progress=hit?1:clamp(1-gap/span,0,.98)
      const rank=hit?distance/radius:2-progress
      if(rank<cost){best={hit,i:t.index,progress};cost=rank}
    }
    return best
  }
  function feedback(u,now){
    const p=u.point,drop=!!u.targets.length
    const timing=p.hold>0&&u.since!=null&&(!p.action||u.hit)
    const elapsed=timing?Math.max(0,now-u.since):0
    const held=timing&&elapsed>=1000*p.hold
    const ready=p.hold?held:!!u.hit
    const frac=timing?Math.min(1,elapsed/(1000*p.hold)):u.progress||0
    return {frac,ready,held,remaining:timing&&!held?p.hold-elapsed/1000:0,
      cue:ready&&(drop||!!p.hold)}
  }
  // Ordered hints never grant access. Bone transforms, tool, gauge and hidden flags do.
  const routes={
    '4.1':[26,27,28], '5.1':[15,17,18], '7.1':[28,29,30,31,32],
    '8.1':[11,33,34,35], '9.1':[29,36,37], '10.1':[18,19,20,21,26],
    '10.2':[1,2], '11.1':[3,5,9], '12.1':[22,23,24,25,35],
    '13.1':[5,6,7,8,9,10], '17.1':[16,20,26], '20.2':[1,2],
    '20.5':[19,25,26,29], '21.1':[1,10,11], '23.2':[4,19,20],
    '24.1':[1,2], '24.3':[2,3], '24.4':[21,22,26]
  }
  // A chain can require fewer hits than the point's internal reset count.
  function repeatGoal(c,p){
    return DatingMod.plan(c)?.find(s=>s.key===p.key)?.hits ||
      (p.target?p.count:Math.min(p.count,p.mix.length)||p.count)
  }
  function route(c){
    const path=DatingMod.plan(c)
    if(path)return path.map(s=>s.num)
    if(c.graph)return
    if(c.id===16 && c.stage===1) return [8,c.tool===21?16:c.tool===22?17:15]
    if(c.id===14 && c.stage===1 && c.value<100) return [1,11,13]
    return routes[c.id+'.'+c.stage]
  }
  function highlights(c,visible){
    const result=new Set(),path=route(c)
    if(c.lesson){
      const t=DatingAuthor.current(c)
      if(t&&DatingAuthor.ready(c,t)&&visible.some(p=>p.key===t.p.key&&p.tool===t.p.tool))result.add(t.p.key)
      return result
    }
    const is=k=>c.id+'.'+c.stage===k
    const match=p=>p.tool===c.tool
    if(c.g.wilMenu){
      const edges=c.graph?.edges.get(c.playing?.name)
      for(const p of visible)if(edges?.has(p.key)||(!edges&&p.menuIcon))result.add(p.key)
      return result
    }
    const gates=c.pts.filter(p=>p.target&&match(p))
    const add=p=>result.add(p.key)
    const custom=DatingMod.plan(c)
    if(custom){
      for(let i=custom.length-1;i>=0;i--){
        const p=visible.find(p=>p.key===custom[i].key)
        if(p){add(p);break}
      }
      if(result.size||c.focus)return result
    }
    visible.filter(p=>p.target).forEach(add)
    if(result.size) return result
    if(is('14.2'))visible.filter(p=>p.key.includes('_gauge')).forEach(add)
    if(!c.graph&&is('3.2')) visible.filter(p=>[8,10,11].includes(p.num)).forEach(add)
    if(path && gates.length){
      for(const n of path.slice().reverse()){
        const pts=visible.filter(p=>p.num===n)
        if(pts.length){pts.forEach(add);break}
      }
      if(is('14.1') && !visible.some(p=>p.num===11||p.num===13))
        visible.filter(p=>p.num===5||p.num===21).forEach(add)
    }
    if(!result.size && c.g.gauge){
      const gate=gates.find(p=>p.range)
      if(gate) visible.filter(p=>(gate.range[0]-c.value)*(p.scores?.[0]||p.successScore||0)>0).forEach(add)
    }
    return result
  }
  const toolName=t=>t===101?tr('蘑菇','Mushroom'):t===102?tr('振动道具','Vibration'):t===14?tr('陀螺仪 · tool14','Gyro · 14'):t?'tool'+t:tr('基础工具','Base')
  function guide(c){
    const {g,playing:a,id,stage,tool,value}=c
    if(a?.target) return tr('过渡结束后进入阶段 ','Transition to stage ')+(a.point?.targetName||a.target)
    if(a?.lock) return tr('正在播放入场动作…','Playing the entrance…')
    if(a?.sample) return tr('试播中，结束后回到待机。','Inspecting a clip. Playback will return to idle.')
    const custom=DatingMod.plan(c)
    if(custom && (c.focus||!g.gauge)){
      let text=DatingMod.guide(c,custom)
      if(id===3&&stage===2&&!c.focus){
        const alt=c.pts.find(p=>p.num===11&&p.tool===tool)
        if(alt&&c.graph.edges.get(custom.at(-2)?.clip)?.has(alt.key))text+=tr(' 或 11',' or 11')
      }
      return text
    }
    if(id===14 && stage===2) return tr('护身符随进度切换。满 150 后点 38，进度回到 15。','The charm changes with the gauge. Tap 38 at 150 to return to 15.')
    if(!c.graph && id===3 && stage===2) return tr('连点 8 号 5 次，再接 10 或 11。','Tap 8 five times, then 10 or 11.')
    if(c.g.wilMenu){
      if(a?.point?.menuIcon)return tr('33 返回常规 · 21 站立后背 · 3 背面便当','33 Return · 21 Standing · 3 Suspended')
      if(c.graph?.edges.has(a?.name))return tr('点亮起的接续点，或等待动作播完。','Tap a lit follow-up or let the clip finish.')
      return tr('威廉明娜导图 · 选路线跟随金圈，或点 25 打开姿势菜单。','Pick a route or tap 25 for the pose menu.')
    }
    const all=c.pts.filter(p=>p.target),gates=all.filter(p=>p.tool===tool)
    if(!all.length) return tr('本阶段可自由互动。切换工具或点「重来」体验其他路线。','Explore the available points, or restart to try another route.')
    if(!gates.length) return tr('切换工具以继续：','To continue, select ')+[...new Set(all.map(p=>toolName(p.tool)))].join(' / ')
    if(c.graph&&id===14&&stage===1&&value<100){
      const route=custom?DatingMod.guide(c,custom):tr('选择加分触点','Use positive gauge points')
      return route+tr(' · 满 100 后点护身符。',' · Tap the charm at 100.')
    }
    if(id===14 && stage===1) return value<100 ?
      tr('依次点 1 → 11 → 13，或间隔一秒多点几次 5。满 100 后点护身符。','Try 1 → 11 → 13 or tap 5 at intervals over 1 s. At 100 tap the charm.'):
      tr('已满 100，点金圈护身符进入下一阶段。','At 100, tap the gold charm to advance.')
    if(id===18 && stage===2 && tool===14) return tr('横拖 10 返回阶段 1。换基础工具可前往阶段 3。','Drag 10 horizontally to return to stage 1. Choose Base for stage 3.')
    if(!c.graph&&id===21&&stage===1)return tr('拖 1 到金色 20 号环，保持 0.3 秒后松开。约 6 秒后点 10，再等约 6.7 秒点 11。','Drag 1 to gold ring 20. Hold 0.3 s, release, then tap 10 after about 6 s and 11 about 6.7 s later.')
    if(!c.graph&&id===10&&stage===1)return tr('按顺序点 18 × 2 → 19 × 3 → 20 × 2 → 21 → 26。下一点亮起就接。','Try 18 × 2 → 19 × 3 → 20 × 2 → 21 → 26. Follow each new marker.')
    if(c.graph&&!g.gauge&&gates.every(p=>!c.graph.paths.has(p.key)))
      return tr('暂未找到可达的切换点。可尝试其他工具或直接选阶段。','No visible route found. Try another tool or select a stage.')
    const path=route(c)
    if(path){
      const steps=path.map(n=>{
        const p=c.pts.find(p=>p.num===n&&p.tool===tool)
        if(!p)return n
        if(p.hold)return n+tr('（按住 ',' (hold ')+p.hold+' s'+tr('）',')')
        if(rapid(p)){
          const count=Math.min(p.count,p.mix.length)
          return n+' × '+count
        }
        return n
      }).join(' → ')
      const note=tr('下一点亮起时接续，可选 0.5× 慢放。','Tap the next point as it lights up. Try 0.5× speed.')
      return steps+' · '+note
    }
    return gates.map(p=>{
      if(!inRange(value,p.range))return tr('先将进度调至 ','Bring the gauge to ')+[...new Set(p.range)].join('–')+tr('，再点 ','. Then tap ')+p.num
      if(rapid(p))return tr('连点 ','Tap ')+p.num+' × '+p.count+tr('，间隔不超过 ',' within ')+p.reset+tr(' 秒。',' s per tap.')
      return (p.action?tr('沿箭头拖动 ','Drag along the arrow from '):p.hold?tr('按住 ','Hold '):tr('点按 ','Tap '))+(p.badge||p.num)+
        (p.hold?tr('，保持 ',' for ')+p.hold+' s':'')+tr(' → 阶段 ',' → stage ')+(p.targetName||p.target)
    }).join('  /  ')
  }
  return {clamp,inRange,choice,motion,step,endpoints,gesture,feedback,guide,route,highlights,part,identify,toolName,rapid,repeatGoal}
})()
