'use strict'
// A named author group can use its own skeleton, idle, entry and exact point set.
// Numeric groups extend or override a base stage, preserving its untouched bindings.
const DatingManifest=(()=>{
  const token=x=>typeof x==='string'&&x.trim()&&x.length<=240?x.trim():''
  const sizes=(s,def=200)=>Array.isArray(s)&&s.length===2&&s.every(v=>Number.isFinite(v)&&v>0&&v<=50000)?s:[def,def]
  const toolCode=t=>Number.isInteger(t)?t:({modtool1_s1:101,modtool1:101,modtool2:102})[t]||0
  const labels={stage1_pulled:['1 · 特写','1 · Detail'],stage3_nude:['3 · 扩展','3 · Extra'],stage4_nude:['4 · 扩展','4 · Extra'],
    stage_tear:['特别场景','Special'],stage_tear_wet:['特别场景 B','Extra B'],stage_sex_thrust:['加速前','Tempo I'],stage_sex_fast:['加速后','Tempo II'],stage_tear_climax:['尾声','Outro'],
    stage_anal_act2:['透视 ①','View 1'],stage_anal_act3:['透视 ②','View 2'],stage_anal_act5:['透视 ③','View 3'],stage_anal_act6_after:['透视 ④','View 4']}
  function compile(id,definition){
    const {base,middle,author,spec}=definition
    const book=new Map(),names=new Map(),problems=[]
    for(const [k,g] of Object.entries(DatingCatalog[id])){
      const stage=+k
      book.set(stage,{...g,owner:middle&&stage>=3?middle:base,stage,pts:[...g.pts]})
    }
    for(const group of spec.groups){
      const name=token(group?.name),idle=token(group?.idle)
      if(!name||!idle||names.has(name))continue
      const stage=1000+names.size
      names.set(name,stage)
      const owner=middle&&name==='stage1_pulled'?base:author
      const tools=(Array.isArray(group.tools)?[...new Set(group.tools.map(toolCode))]:[]).map(v=>[v,''])
      const displayNumber=middle&&labels[name]?tr(...labels[name]):undefined
      book.set(stage,{stage,label:name,displayNumber,owner,authored:true,idle,switch:token(group.enter),tools,pts:[]})
    }
    const resolve=k=>names.get(k)??(Number.isInteger(k)&&book.has(k)?k:undefined)
    let bound=0
    for(const item of spec.points){
      const g=book.get(resolve(item?.group)),key=token(item?.bone)
      if(!g||!key){problems.push(key||'?');continue}
      const drag=item.drag,click=item.click,drop=drag?.drop
      const press=drop?.press||item.press
      const next=press?.next??drop?.next??click?.next,target=resolve(next)
      const leave=token(press?.leave||drop?.leave||click?.leave)
      const mix=drag?[token(drag.begin),token(press?.success||drag.end)]:press?[token(press.loop),token(press.success)].filter(Boolean):
        Array.isArray(click?.anims)?click.anims.map(token).filter(Boolean):[]
      if((next!=null&&!target)||(!mix.some(Boolean)&&!target)||drag&&!mix[0]&&!target){
        problems.push(key);continue
      }
      const tool=toolCode(item.tool)
      if(tool&&!g.tools.some(t=>t[0]===tool))g.tools=[...(g.tools.length?g.tools:[[0,'']]),[tool,'']]
      const existing=g.pts.findIndex(p=>p.key===key&&p.tool===tool)
      const num=Number(/(?:^|_)point_?\d+_(\d+)_/i.exec(key)?.[1])||g.pts[existing]?.num||0
      const p={key,n:num,num,tool,action:drag?1:0,size:sizes(item.size),reset:1,
        mix,target:target||0,motion:leave,instant:!!target&&!leave,author:true,
        targetName:book.get(target)?.displayNumber||book.get(target)?.label||target,badge:num?'':/_ab$/i.test(key)?'A/B':String(g.pts.length+1)}
      if(!num)p.n=p.num=Math.max(50,...g.pts.map(q=>(q.num||0)+1))
      if(press){
        p.hold=Number(press.hold)||.1;p.holdType=2
        p.loops=[token(press.loop)];p.fail=[token(press.fail)]
        p.success=[token(press.success||press.leave)]
      }
      if(item.after)p.after=token(item.after)
      if(drag){
        if(existing>=0&&!g.pts[existing].action&&g.pts[existing].author){
          p.tap=g.pts[existing].mix[0];p.n=p.num=g.pts[existing].num;p.badge=g.pts[existing].badge
        }
        p.radius=Number.isFinite(drag.radius)&&drag.radius>0?drag.radius:65
        p.followDrag=drag.follow===true
        if(drop){
          const parent=token(drop.bone)
          if(!parent){problems.push(key);continue}
          p.dest=[{parent,pos:[0,0],size:sizes(drop.size)}]
        }
      }
      if(existing<0)g.pts.push(p)
      else g.pts[existing]=p
      bound++
    }
    if(!bound)return null
    // Nebris uses the same three idle numbers in both files. Keep the author's
    // keys and transition IDs intact, and number only their UI representations.
    if(id===1 && base!==author && names.size===3 &&
       [1,2,3].every(n=>names.has('NebrisB'+n)&&book.has(n))){
      for(const n of [1,2,3]){
        book.get(n).displayNumber=n+'-1'
        book.get(names.get('NebrisB'+n)).displayNumber=n+'-2'
      }
      for(const g of book.values()){
        g.pts=g.pts.map(p=>{
          const targetName=book.get(p.target)?.displayNumber
          return targetName?{...p,targetName}:p
        })
      }
    }
    if(middle)for(const g of book.values()){
      // The legacy 23 anchor is parked ~46000 units away. Keep its author metadata
      // but use the live, same-tool binding for the identical destination.
      if(g.label==='stage3_nude'){
        const active=g.pts.find(p=>p.key==='point3_tear_trigger'&&p.tool===101)
        g.pts=g.pts.filter(p=>!(active&&p.key==='point3_sex1_modtool1'&&p.tool===101&&p.target===active.target&&p.motion===active.motion))
      }
      if(g.authored)g.tools=g.tools.filter(([v])=>g.pts.some(p=>p.tool===v))
      if(g.tools.some(([v])=>v===101))g.tools.sort(([v],[w])=>(w===101)-(v===101))
      for(const p of g.pts)if(p.author&&p.num>=50)p.badge=String(p.num)
    }
    return {base,middle,author,book,bound,marker:spec.marker,problems}
  }
  function describe(desc,model,program=model.datingProgram){
    const url=model.skeletonUrl
    const stages=program?[...program.book.values()].filter(g=>g.owner===url&&model.data.findAnimation(g.idle)).map(g=>g.stage):
      Object.keys(DatingCatalog[desc.id]).map(Number).filter(n=>model.data.findAnimation(DatingCatalog[desc.id][n].idle))
    return {...desc,stages,model,url,program}
  }
  async function attach(model){
    const desc=DatingRules.identify(model.skeletonUrl)
    if(!desc)return
    try{
      const def=await preload.datingManifest(model.skeletonUrl)
      if(!def)return
      // Keep the original URL for matching even if Windows changes path case.
      const toURL=async f=>{
        const own=decodeURIComponent(new URL(model.skeletonUrl).pathname.slice(1))
        return f.replaceAll('\\','/').toLowerCase()===own.toLowerCase()?model.skeletonUrl:getFileUrl(f)
      }
      def.base=await toURL(def.base)
      def.author=await toURL(def.author)
      if(def.middle)def.middle=await toURL(def.middle)
      const program=compile(desc.id,def)
      if(program&&describe(desc,model,program).stages.length)model.datingProgram=program
    }catch(e){console.warn('Dating metadata unavailable',e.message)}
  }
  return {compile,describe,attach}
})()
