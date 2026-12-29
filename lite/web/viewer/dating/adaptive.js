'use strict'
// Adapt each loaded skeleton independently. The shared catalog and Spine data stay immutable.
const DatingMod=(()=>{
  const scans=new WeakMap()
  function inside(id,x,y){
    const maxY=id===18?2480:id===14?2010:id===4?1650:1610
    return Number.isFinite(x+y)&&Math.abs(x)<([1,2,8,19].includes(id)?1980:1680)&&Math.abs(y)<maxY
  }
  function live(b,id,p){
    const menu=p?.menuIcon&&id===6&&Math.abs(b.worldX-1278)<100&&Math.abs(b.worldY-2070)<100
    return b.active && (menu||inside(id,b.worldX,b.worldY)) && Math.hypot(b.a,b.c)>.0001 && Math.hypot(b.b,b.d)>.0001
  }
  function parse(name,stage){
    const m=/^point_?(\d+)_(\d+)_(touch|drag)(?:_follow)?(?:_tool(\d+))?(?:_follow)?$/i.exec(name)
    if(!m||+m[1]!==stage||!+m[2])return
    return {key:name,num:+m[2],tool:+m[4]||0,action:m[3].toLowerCase()==='drag'?1:0}
  }
  // The local server uses an ephemeral port, so key saved adjustments by the
  // complete encoded file path and stage. The tool is checked per record.
  function storageKey(c){
    if(!c.source.url)return ''
    return 'bd2:touch:v1:'+decodeURIComponent(new URL(c.source.url).pathname.split('/media/').pop())+'#'+c.stage
  }
  function read(c){
    try{
      const key=storageKey(c)
      if(!key)return []
      const a=JSON.parse(bd2Store.getItem(key)||'[]')
      return Array.isArray(a)?a.filter(v=>v&&typeof v.key==='string'&&typeof v.bone==='string'&&typeof v.clip==='string'&&Number.isInteger(v.tool)).slice(0,256):[]
    }catch{return []}
  }
  function write(c,key,bone,clip,remove=false){
    const id=storageKey(c)
    if(!id)throw Error(tr('无法定位此 Mod。','No local Mod path.'))
    const records=read(c).filter(v=>v.key!==key||v.tool!==c.tool)
    const point=c.g.pts.find(p=>p.key===key&&p.tool===c.tool)
    if(!remove){
      if(!c.sk.findBone(bone))throw Error(tr('未找到该骨骼。','Bone not found.'))
      if(clip&&!c.clip(clip))throw Error(tr('未找到该动作。','Animation not found.'))
      if((!point||point.custom)&&!clip)throw Error(tr('新点需要选择动作。','Choose an animation for the new point.'))
      if(!point){
        const existing=c.g.pts.filter(p=>p.tool===c.tool).map(p=>p.num)
        let num=50
        while(existing.includes(num))num++
        key='custom_'+num
      }
      if(records.length>=256)throw Error(tr('本阶段的自定义记录已满。','Too many overrides for this stage.'))
      records.push({key,tool:c.tool,bone,clip})
    }
    if(records.length)bd2Store.setItem(id,JSON.stringify(records))
    else bd2Store.removeItem(id)
    scans.delete(c.source.model.data)
  }
  function simple(p){
    return p&&!p.action&&!p.target&&!p.hold&&!p.count&&!p.hidden&&!p.scores
  }
  function bind(c,base){
    const {stage,sk,clips}=c
    const known=new Set(base.pts.map(p=>p.key))
    const spare=base.authored?[]:sk.bones.filter(b=>!known.has(b.data.name)).map(b=>parse(b.data.name,stage)).filter(Boolean)
    const tools=base.tools.length?base.tools.slice():[[0,'']]
    const pts=base.pts.map(p=>({...p,mix:[...p.mix]}))
    const claimed=new Set(pts.flatMap(p=>[...p.mix,...(p.success||[]),...(p.fail||[]),p.stop]))
    // Accept strict numbered siblings only. Backup, test, named alternatives and
    // clips assigned to other logical IDs must never replace a configured action.
    const groups=new Map()
    for(const [name,a] of clips){
      const m=/^mix(\d+)_(\d+)_(\d+)$/i.exec(name)
      if(!m||+m[1]!==stage||!+m[3]||a.duration<=0)continue
      if(!groups.has(+m[2]))groups.set(+m[2],[])
      groups.get(+m[2]).push([+m[3],name])
    }
    for(const arr of groups.values())arr.sort((a,b)=>a[0]-b[0])
    for(const p of pts){
      const group=groups.get(p.n)
      if(p.author||!group||p.target||p.count||p.hold||p.n!==p.num||!p.mix.length)continue
      const family=new RegExp('^mix'+stage+'_'+p.n+'_[0-9]+$','i')
      if(!p.mix.every(name=>family.test(name)))continue
      const added=group.filter(([,name])=>!claimed.has(name)).map(([,name])=>name)
      const usable=p.mix.filter(name=>clips.get(name)?.timelines.length)
      if(!p.action && usable.length!==p.mix.length && usable.length+added.length>0){
        p.replaced=p.mix.filter(name=>!usable.includes(name))
        p.mix=usable
      }
      if(added.length){
        p.mix.push(...added)
        p.extraMix=added
      }
    }
    for(const b of spare){
      const matches=pts.filter(p=>p.num===b.num&&p.tool===b.tool)
      if(matches.length){
        // A renamed point retains score/target metadata. A second follow bone
        // for the same binding is a position fallback, never an extra action.
        if(matches.length!==1)continue
        const p=matches[0]
        if(!sk.findBone(p.key)&&!p.alias){
          p.alias=b.key
          if(b.action!==p.action){p.action=b.action;delete p.dest}
        }else if(b.action===p.action && /_follow$/i.test(b.key)){
          p.followBone=b.key
        }
        continue
      }
      const mix=(groups.get(b.num)||[]).map(([,name])=>name)
      if(!mix.length||b.action&&mix.length<2)continue
      if(!tools.some(t=>t[0]===b.tool))tools.push([b.tool,sk.data.findSkin('skin_'+b.tool)?'skin_'+b.tool:''])
      pts.push({...b,n:b.num,size:[200,200],reset:1,mix,added:true})
    }
    // Apply explicit user adjustments last. No scripts or file paths from the
    // Mod are executed. The catalog still owns all transition and scoring rules.
    c.edits=read(c)
    for(const edit of c.edits){
      const {key,tool,bone,clip}=edit
      if(!tools.some(t=>t[0]===tool)||!sk.findBone(bone)||clip&&!clips.has(clip))continue
      let p=pts.find(p=>p.key===key&&p.tool===tool)
      if(!p&&/^custom_[0-9]{2,3}$/.test(key)&&clip){
        const num=+key.slice(7)
        if(pts.some(q=>q.num===num&&q.tool===tool))continue
        p={key,num,n:num,tool,size:[200,200],action:0,mix:[clip],custom:true,reset:1}
        pts.push(p)
      }
      if(!p)continue
      p.alias=bone
      p.manual=true
      delete p.followBone
      if(clip&&simple(p)){
        p.mix=[clip]
        delete p.extraMix
        delete p.replaced
      }
    }
    return {...base,pts,tools}
  }
  function reactions(p){
    if(p.target)return []
    if(p.afterWait)return [...p.mix,p.afterWait].map(clip=>({clip,hits:1}))
    if(p.after&&p.after!=='hold')return [...p.mix,p.after].map(clip=>({clip,hits:1}))
    if(p.hold && p.success?.length)return p.success.map((clip,i)=>({clip,ring:i+1,hits:1}))
    const start=p.action?1:0
    return p.mix.slice(start).map((clip,i)=>({clip,hits:i+1}))
  }
  function bone(p,id){
    return p.follow && live(p.follow,id) ? p.follow : p.bone
  }
  // Sample independent Spine poses at point keys, never seek the displayed tracks.
  // The result is advisory only. Hit testing always uses the live pose.
  function analyse(c){
    const {lib,data}=c.source.model, {id,g,tool}=c
    const pts=c.pts.filter(p=>p.tool===tool)
    const idle=new Set(pts.filter(p=>live(bone(p,id),id,p)&&!c.hiddenSet.has(p.key)).map(p=>p.key))
    const hidden=pts.filter(p=>!idle.has(p.key))
    const edges=new Map(),paths=new Map()
    const roots=pts.filter(p=>idle.has(p.key))
    for(const p of roots)paths.set(p.key,[{key:p.key,num:p.num}])
    if(!hidden.length)return {idle,edges,paths}
    const probe=new lib.Skeleton(data)
    if(c.skin)probe.setSkinByName(c.skin)
    const test=hidden.map(p=>({p,b:probe.bones[p.bone.data.index],f:p.follow&&probe.bones[p.follow.data.index]}))
    const direct=new Set(),parents=new Set()
    for(const {b,f} of test)for(const point of [b,f]){
      if(!point)continue
      direct.add(point.data.index)
      for(let n=point.parent;n;n=n.parent)parents.add(n.data.index)
    }
    // Retain Spine's dependency order on the independent probe only. A path
    // or physics constraint on a relevant bone requires the complete pose.
    const relevant=new Set([...parents,...direct].map(i=>probe.bones[i]))
    const constraints=new Set()
    let full=!Array.isArray(probe._updateCache)
    for(let changed=true;changed&&!full;){
      changed=false
      for(const k of [...probe.ikConstraints,...probe.transformConstraints,...probe.pathConstraints,...(probe.physicsConstraints||[])]){
        if(constraints.has(k)||!(k.bones||[k.bone]).some(b=>relevant.has(b)))continue
        if(!k.bones||!k.target?.data||!probe.bones.includes(k.target)){full=true;break}
        constraints.add(k)
        for(let b of [...k.bones,k.target]){
          while(b&&!relevant.has(b)){relevant.add(b);b=b.parent;changed=true}
        }
      }
    }
    if(!full)probe._updateCache=probe._updateCache.filter(t=>relevant.has(t)||constraints.has(t))
    const base=c.clip(g.idle),sampled=new Map()
    // Mesh, slot and draw-order timelines cannot reposition a bone. Sampling
    // bone and constraint timelines avoids repeatedly deforming the entire atlas.
    const pose=a=>a.timelines.filter(t=>t.boneIndex!=null&&(full||relevant.has(probe.bones[t.boneIndex])) || t.ikConstraintIndex!=null ||
      t.transformConstraintIndex!=null || t.pathConstraintIndex!=null || t.physicsConstraintIndex!=null)
    const setup=pose(base)
    function sample(a){
      if(sampled.has(a.name))return sampled.get(a.name)
      const windows=new Map(),d=a.duration
      sampled.set(a.name,windows)
      if(!Number.isFinite(d)||d<=0)return windows
      const keys=new Set([0,Math.min(.07,d*.4),d*.5,Math.max(0,d-.14),Math.max(0,d-.055),Math.max(0,d-.004)])
      let parent=false,hasKey=false
      for(const t of a.timelines){
        const j=t.boneIndex
        if(parents.has(j))parent=true
        if(!direct.has(j)||!t.frames)continue
        hasKey=true
        const count=t.getFrameEntries()
        for(let k=0;k<t.frames.length&&keys.size<72&&count>0;k+=count){
          const time=t.frames[k]
          if(time>=0&&time<d){
            keys.add(time)
            if(time+.065<d)keys.add(time+.065)
          }
        }
      }
      if(!hasKey&&!parent&&!constraints.size&&!full)return windows
      for(let k=1;k<Math.min(12,Math.ceil(d/.45));k++)keys.add(k*d/Math.min(12,Math.ceil(d/.45)))
      const active=new Map(),tracks=pose(a)
      for(const t of [...keys].sort((a,b)=>a-b)){
        probe.setBonesToSetupPose()
        const it=base.duration?t%base.duration:t
        for(const track of setup)track.apply(probe,-1,it,null,1,lib.MixBlend.first,lib.MixDirection.mixIn)
        for(const track of tracks)track.apply(probe,-1,t,null,1,lib.MixBlend.replace,lib.MixDirection.mixIn)
        SpineRuntime.updateWorld({skel:probe,lib},0,true)
        for(const {p,b,f} of test){
          if(!live(b,id,p)&&!(f&&live(f,id,p))){active.delete(p.key);continue}
          const start=active.get(p.key)??t
          active.set(p.key,start)
          // Reject one-frame crossings while a parked point travels off screen.
          if(t-start>=.045&&!windows.has(p.key))windows.set(p.key,start)
        }
      }
      return windows
    }
    // Breadth-first search keeps a short reachable chain per point and tool.
    for(let i=0;i<roots.length;i++){
      const p=roots[i],prefix=paths.get(p.key)
      for(const r of reactions(p)){
        const a=c.clip(r.clip)
        if(!a)continue
        for(const [key,time] of sample(a)){
          if(key===p.key || c.hiddenSet.has(key)&&!p.hidden?.includes(key))continue
          const next=hidden.find(q=>q.key===key)
          if(!edges.has(a.name))edges.set(a.name,new Map())
          edges.get(a.name).set(key,time)
          if(paths.has(key))continue
          const path=prefix.slice()
          path[path.length-1]={...path.at(-1),...r,clip:a.name}
          path.push({key,num:next.num,time})
          paths.set(key,path)
          roots.push(next)
        }
      }
    }
    return {idle,edges,paths}
  }
  function scan(c){
    const data=c.source.model.data
    let cache=scans.get(data)
    if(!cache){cache=new Map();scans.set(data,cache)}
    const key=JSON.stringify([c.id,c.stage,c.tool,c.skin])
    if(!cache.has(key))cache.set(key,analyse(c))
    return cache.get(key)
  }
  function plan(c){
    if(c.lesson)return c.lesson.row.steps.map(t=>t.s)
    const paths=c.graph?.paths
    if(!paths)return
    if(c.focus&&paths.has(c.focus))return paths.get(c.focus)
    const pts=c.pts.filter(p=>p.tool===c.tool)
    const gate=pts.find(p=>p.target&&DatingRules.inRange(c.value,p.range)&&paths.get(p.key)?.length>1)
    if(gate)return paths.get(gate.key)
    const side=c.id===3&&c.stage===2?10:c.id===14&&c.stage===1&&c.value<100?13:null
    if(side)return paths.get(pts.find(p=>p.num===side)?.key)
  }
  function describe(c,path){
    return path.map(s=>{
      const p=c.pts.find(p=>p.key===s.key)
      let text=(p.action?tr('拖 ','Drag '):'')+(p.badge||s.num)
      if(s.ring&&p.dest?.length>1)text+=tr(' 到环 ',' to ring ')+s.ring
      if(p.hold)text+=tr(' 保持 ',' hold ')+p.hold+'s'
      if(s.hits>1)text+=(p.extraMix||p.random)?tr('（变体 ',' (variant ')+s.hits+tr('）',')'):' × '+s.hits
      return text
    }).join(' → ')
  }
  function guide(c,path){
    const a=c.playing
    let text=describe(c,path)
    const i=path.findIndex(s=>s.key===a?.point?.key)
    if(i>=0&&i+1<path.length){
      const n=path[i+1],time=c.graph.edges.get(a.name)?.get(n.key)
      if(time==null)return text
      const remain=time-a.entry.trackTime
      if(remain>.1)text+=tr(' · 约 ',' · ~')+remain.toFixed(1)+tr(' 秒后接 ',' s to ')+n.num
    }
    return text
  }
  return {live,bind,bone,scan,plan,describe,guide,write,simple}
})()
