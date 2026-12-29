'use strict'
// A separate skeleton and animation state share only immutable data and atlas textures
// with the ordinary preview. Leaving interaction mode resumes the original tracks.
class DatingSession {
  constructor(source,stage,tool,enter,events,adaptive=true){
    this.source=source
    const {id,model}=source, {lib,data}=model
    this.id=id
    this.stage=stage
    this.events=events
    this.adaptive=adaptive
    this.sk=new lib.Skeleton(data)
    this.st=SpineRuntime.newState(lib,data)
    this.clips=new Map(data.animations.map(a=>[a.name,a]))
    const base=source.program?.book.get(stage)||DatingCatalog[id][stage]
    this.g=adaptive?DatingMod.bind(this,base):base
    if(adaptive&&typeof DatingAuthor!=='undefined')DatingAuthor.patch(this,this.g)
    this.counters=new Map()
    this.hidden=new Map()
    this.hiddenSet=new Set(this.g.pts.flatMap(p=>p.hidden||[]))
    this.clock=0
    this.auto=0
    this.value=this.g.gauge?.start||0
    this.tools=this.g.tools.length?this.g.tools:[[0,'']]
    this.tool=this.tools.some(t=>t[0]===tool)?tool:this.tools[0][0]
    this.pts=[]
    this.missing=[]
    for(const p of this.g.pts){
      if(!p.n&&!p.target || p.action===2 && !p.target && !p.dest) continue
      const bone=this.sk.findBone(p.alias||p.key)
      if(!bone){this.missing.push(p.key);continue}
      if(p.target && !p.instant && !this.clip(DatingRules.motion(p))) this.missing.push(DatingRules.motion(p))
      if(!p.target && !p.mix.some(n=>this.clip(n)) && !p.success?.some(n=>this.clip(n))){
        this.missing.push(p.key)
        continue
      }
      this.pts.push({...p,bone,follow:p.followBone&&this.sk.findBone(p.followBone)})
    }
    this.st.setAnimation(0,this.g.idle,true)
    this.useSkin()
    this.apply(0,true)
    if(enter && this.g.switch) this.play(this.g.switch,{lock:true})
  }
  clip(name){return this.clips.get(name?.trim())}
  useSkin(requested){
    const data=this.sk.data
    let skin=requested ?? new Map(this.tools).get(this.tool)
    this.missingSkin=skin&&!data.findSkin(skin)?skin:''
    if(!skin||this.missingSkin) skin=data.findSkin('default')?'default':data.skins[0]?.name
    if(skin){this.sk.setSkinByName(skin);this.sk.setSlotsToSetupPose()}
    this.skin=skin||''
    this.apply(0,true)
    this.focus='';this.lesson=null;this.waitingStep=false
    this.variant=''
    this.graph=null
    if(this.adaptive){
      try{this.graph=DatingMod.scan(this)}
      catch(e){this.events.warn(tr('无法推算路线，保留实时触点。','Route analysis unavailable. Live points remain active.'));console.warn(e)}
    }
  }
  switchTool(tool,skin){
    if(this.playing?.lock)return
    this.rest(true)
    this.tool=tool
    this.useSkin(skin)
  }
  apply(dt,reset=false){
    this.st.update(dt)
    this.st.apply(this.sk)
    SpineRuntime.updateWorld({skel:this.sk,lib:this.source.model.lib},dt,reset)
  }
  clearHidden(){this.hidden.clear();this.only=false}
  rest(clear=false){
    this.playing=null
    this.st.clearTrack(1)
    if(clear){this.counters.clear();this.clearHidden();this.last=null}
    this.sk.setToSetupPose()
    this.apply(0)
  }
  play(name,props={}){
    const anim=this.clip(name)
    if(!anim){
      if(name)this.events.warn(tr('缺少动画 ','Missing animation ')+name)
      return false
    }
    // Restore unkeyed bones before replacing a reaction (including off-screen triggers).
    this.st.clearTrack(1)
    this.sk.setToSetupPose()
    const entry=this.st.setAnimation(1,anim.name,!!props.loop)
    entry.mixDuration=0
    entry.timeScale=props.scrub?0:1
    this.playing={...props,entry,name:anim.name}
    if(!props.scrub&&!props.loop)this.events.sound?.(anim.name,this.source.url)
    this.apply(0)
    return true
  }
  position(p){
    const b=DatingMod.bone(p,this.id)
    return {x:b.worldX,y:b.worldY}
  }
  live(p){
    return DatingMod.live(DatingMod.bone(p,this.id),this.id,p)
  }
  available(p){
    return !this.playing?.lock && !this.playing?.sample && p.tool===(this.lesson?DatingAuthor.tool(this):this.tool) &&
      DatingRules.inRange(this.value,p.range) && (!(this.only||this.hiddenSet.has(p.key))||this.hidden.has(p.key))
  }
  score(delta){
    const g=this.g.gauge
    if(!g||!delta)return ''
    const old=this.value
    this.value=DatingRules.clamp(old+delta,...g.range)
    const event=g.events.find(([v,n,up,down])=>n&&((up&&old<v&&this.value>=v)||(down&&old>v&&this.value<=v)))
    if(event && this.id===22 && this.stage===2 && this.value===0)this.value=g.start
    return event?.[1]||''
  }
  act(p,now,held=false,index=0){
    if(!this.available(p))return false
    const r=DatingRules.step(p,this.counters.get(p.key),now,held,index)
    if(p.random&&this.focus&&!p.count&&!p.hold&&!r.target){
      const preferred=this.graph?.paths.get(this.focus)?.find(s=>s.key===p.key)?.clip
      if(preferred&&p.mix.includes(preferred))r.clip=preferred
    }
    if(p.extraMix && !r.target){
      const choices=p.action?p.mix.slice(1):p.mix
      const selected=this.focus&&this.graph?.paths.get(this.focus)?.find(s=>s.key===p.key)?.clip
      r.clip=choices.includes(this.variant)?this.variant:selected||choices[(r.sequence-1)%choices.length]
    }
    if(this.lesson)DatingAuthor.pinned(this,p,r)
    if(r.target&&p.instant){
      this.events.log((p.badge||p.num)+' → '+p.targetName)
      this.events.next(r.target,null)
      return true
    }
    if(r.target&&!this.clip(r.clip)){
      this.rest()
      this.events.warn(tr('缺少过渡动画，保留当前阶段。','Missing transition. Staying in this stage. ')+r.clip)
      return false
    }
    if(!r.target && r.clip && !this.clip(r.clip)){
      const sub=p.mix.find(n=>this.clip(n))
      if(sub){this.events.log(r.clip+' → '+sub+tr('（替代）',' (fallback)'));r.clip=sub}
    }
    if(this.lesson)DatingAuthor.advance(this,p,r)
    this.last=p
    this.counters.set(p.key,r)
    if(this.hidden.has(p.key)||p.hidden)this.clearHidden()
    if(p.hidden){
      for(const k of p.hidden)this.hidden.set(k,this.clock+(p.window||5))
      this.only=!!p.hideOther
    }
    const old=this.value,follow=this.score(r.score),d=this.value-old
    const suffix=(DatingRules.rapid(p)?'  ['+r.hits+'/'+Math.max(r.hits,DatingRules.repeatGoal(this,p))+']':'')+(d?'  '+(d>0?'+':'')+d:'')
    this.events.log(p.num+(p.num!==p.n?' (ID '+p.n+')':'')+' → '+(r.clip||this.g.idle)+suffix)
    if(r.target)return this.play(r.clip,{point:p,lock:true,target:r.target})
    if(!this.play(r.clip,{point:p,follow:follow===r.clip?'':follow})){
      this.rest()
      if(follow)this.play(follow)
    }
    return true
  }
  drag(p,q){
    const loop=q.hit && p.hold && DatingRules.choice(p.loops,q.i)
    if(loop && this.clip(loop)){
      if(this.playing?.name!==loop)this.play(loop,{point:p,loop:true})
    }else if(this.clip(p.mix[0])){
      if(!this.playing?.scrub || this.playing.point!==p)this.play(p.mix[0],{point:p,scrub:true})
      const a=this.playing
      a.entry.trackTime=a.entry.animation.duration*q.progress
      this.apply(0)
    }
  }
  fail(p,i){
    const clip=DatingRules.choice(p.fail,i)||p.mix[1]||(!p.action&&p.mix[0])
    this.rest()
    const follow=this.score(p.failScore)
    if(clip)this.play(clip,{follow})
    else if(follow)this.play(follow)
  }
  update(dt,now,pressed){
    const g=this.g.gauge
    if(!this.playing?.sample){
      this.clock+=dt
      for(const [k,end] of this.hidden)if(this.clock>=end)this.hidden.delete(k)
      if(!this.hidden.size)this.only=false
      if(g?.auto&&!this.playing?.lock&&DatingRules.inRange(this.value,g.limits)){
        this.auto+=dt
        if(this.auto>=1){
          this.auto-=1
          const event=this.score(g.auto)
          if(event)this.play(event)
        }
      }else this.auto=0
    }
    const a=this.playing,p=a?.point
    if(!pressed && p && !a.lock && DatingRules.rapid(p)){
      const r=this.counters.get(p.key)
      if(r && now-r.at>1000*p.reset && r.hits<p.count && p.stop && r.clip!==p.stop){
        this.counters.delete(p.key)
        this.play(p.stop)
        this.events.log(tr('连点超时 · ','Timeout · ')+p.stop)
      }
    }
    this.apply(dt)
    if(pressed || !a || this.playing!==a || a.loop)return
    if(a.scrub){
      if(a.waiting && !this.hidden.size){this.rest();if(p.stop)this.play(p.stop)}
      return
    }
    if(a.entry.trackTime<a.entry.animation.duration)return
    if(p?.afterWait&&a.name!==p.afterWait&&this.clip(p.afterWait)){
      this.clearHidden()
      this.play(p.afterWait,{point:p,offset:a.entry.animation.duration})
    }else if(p?.after==='hold'&&!a.after){
      a.scrub=true;a.entry.timeScale=0
    }else if(p?.after&&!a.after&&this.clip(p.after)){
      this.play(p.after,{point:p,loop:true,after:true,offset:a.entry.animation.duration})
    }else if(a.target){
      const stage=a.target
      this.rest(true)
      this.events.next(stage,this.g.keep||this.source.program?.middle?this.tool:null)
    }else if(a.follow && this.clip(a.follow)){
      this.play(a.follow)
      this.events.log(tr('进度触发 · ','Gauge · ')+a.follow)
    }else if(p?.hidden && this.hidden.size && !p.cut){
      a.scrub=true;a.waiting=true;a.entry.timeScale=0
    }else{
      if(p?.cut)this.clearHidden()
      this.rest()
    }
  }
}
