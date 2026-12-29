'use strict'
// This player owns a different Skeleton/AnimationState. No point callbacks, scores,
// hidden flags, real switches or random selection run during a demonstration.
const DatingPreview=(()=>{
  function plan(c,row){
    const parts=[]
    function append(clip,step,limit=Infinity,loop=false){
      const a=c.clip(clip)
      if(!a?.duration||!a.timelines.length)return false
      const duration=loop?limit:Math.min(limit,a.duration)
      parts.push({name:a.name,duration,step,loop})
      return true
    }
    for(const [i,t] of row.steps.entries()){
      const {p,s,hits}=t,next=row.steps[i+1]
      const before=parts.length
      const ring=(s.ring||1)-1
      if(p.action)append(p.mix[0],i,Math.min(1.25,c.clip(p.mix[0])?.duration||1))
      if(p.hold&&p.loops?.length)append(DatingRules.choice(p.loops,ring),i,p.hold,true)
      const hitCount=Math.min(60,hits||1)
      for(let j=0;j<hitCount;j++){
        const last=j===hitCount-1
        const move=p.target&&last?DatingRules.motion(p,ring)
          :p.hold&&p.success?.length?DatingRules.choice(p.success,ring)
          :s.cycle?p.mix[s.index+j]
          :DatingRules.rapid(p)?p.mix[j]||p.stop
          :s.clip&&(s.clip===p.afterWait||s.clip===p.after)?p.mix[0]:s.clip||p.mix[p.action?1:0]
        const follow=p.afterWait||((p.after&&p.after!=='hold')?p.after:null)
        const limit=!last?(s.cycle?Infinity:Math.min(.42,Math.max(.08,(p.reset||1)*.55)))
          :next?Math.max(.38,(next.s.time||0)+.18):Infinity
        if(!(p.instant&&p.target)&&!append(move,i,follow&&last?Infinity:limit)){
          if(p.target||!p.action&&!p.hold)return []
        }
        if(last&&follow){
          const playFor=next?Math.max(.25,limit-(c.clip(move)?.duration||0)):Infinity
          append(follow,i,playFor)
        }
      }
      if(parts.length===before)return []
    }
    return parts
  }
  function singles(c){
    const clips=new Map()
    for(const p of c.pts.filter(p=>p.tool===c.tool)){
      for(const n of [...p.mix,...p.success||[],...p.motions||[],p.motion,p.tap,p.stop,p.afterWait]){
        const a=c.clip(n)
        if(!a?.duration||a.duration<2.5||!a.timelines.length||clips.has(n)||/test|bak|back(up)?$/i.test(n))continue
        clips.set(n,{name:n,p,duration:a.duration})
      }
    }
    return [...clips.values()].sort((a,b)=>b.duration-a.duration)
  }
  class Player{
    constructor(c,parts){
      this.c=c
      this.parts=parts
      const {data,lib}=c.source.model
      this.lib=lib
      this.sk=new lib.Skeleton(data)
      if(c.skin)this.sk.setSkinByName(c.skin)
      this.st=SpineRuntime.newState(lib,data)
      this.st.setAnimation(0,c.g.idle,true)
      this.total=parts.reduce((n,t)=>n+t.duration,0)
      this.time=0
      this.index=-1
      this.seek(0)
    }
    get item(){return this.parts[this.index]}
    seek(v){
      this.time=Math.max(0,Math.min(this.total,v))
      let i=0,left=this.time
      while(i<this.parts.length-1&&left>=this.parts[i].duration)left-=this.parts[i++].duration
      if(i!==this.index){
        this.index=i
        this.st.clearTrack(1)
        this.sk.setToSetupPose()
        const en=this.st.setAnimation(1,this.item.name,!!this.item.loop)
        en.mixDuration=0
      }
      this.st.getCurrent(0).trackTime=this.time
      this.st.getCurrent(1).trackTime=left
      this.st.apply(this.sk)
      SpineRuntime.updateWorld({skel:this.sk,lib:this.lib},0,true)
    }
    advance(dt){
      if(this.time+dt>=this.total){this.time=this.total;return false}
      if(dt>=0&&this.st.getCurrent(1).trackTime+dt<this.item.duration){
        this.time+=dt;this.st.update(dt);this.st.apply(this.sk)
        SpineRuntime.updateWorld({skel:this.sk,lib:this.lib},dt)
      }else this.seek(this.time+dt)
      return true
    }
  }
  return {plan,singles,Player}
})()
