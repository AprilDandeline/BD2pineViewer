'use strict'
const DatingPanel=(()=>{
  const R=DatingRules, DB=DatingCatalog
  const $=key=>document.getElementById('date-'+key)
  const label=(key,value)=>{const el=$(key);if(el.textContent!==String(value))el.textContent=value}
  const menu=(key,items,value)=>{
    $(key).replaceChildren(...items.map(([id,name])=>new Option(name,id)))
    if(value!=null)$(key).value=value
  }
  const marks=document.createElement('canvas'),toast=document.createElement('div')
  marks.id='date-marks';toast.id='date-toast'
  marks.hidden=toast.hidden=true
  const backdrop=document.createElement('canvas')
  backdrop.id='date-backdrop';backdrop.hidden=true
  scene.insertBefore(backdrop,cv)
  const fill=DatingView.layer(backdrop,cv)
  scene.append(marks,toast)
  const overlay=marks.getContext('2d')
  let sources=[],primary,extra,c,busy=false,paused=false,pan=false,input=null,active=[],cam
  let sheet,demo=null,hoverRow=null
  function stopDemo(){
    if(!demo)return
    const shift=performance.now()-demo.started
    for(const v of demo.c.counters.values())v.at+=shift
    demo=null
    $('demo').hidden=true
    $('panel').classList.remove('is-demo')
    panelKey=null
  }
  function playPreview(parts,row=null){
    if(!c||busy||c.playing?.lock||input||!parts.length)return
    stopDemo()
    hoverRow=null
    demo=new DatingPreview.Player(c,parts)
    demo.row=row;demo.started=performance.now();demo.paused=false
    $('demo').hidden=false
    $('panel').classList.add('is-demo')
    label('demo-title',row?row.kind:parts[0].name)
    $('demo-title').title=row?.title||parts[0].name
    const panel=$('panel')
    if($('demo').getBoundingClientRect().top<panel.getBoundingClientRect().top+50)
      panel.scrollTop+=$('demo').getBoundingClientRect().top-panel.getBoundingClientRect().top-66
    refresh()
  }
  $('end-demo').onclick=()=>{stopDemo();refresh()}
  $('replay').onclick=()=>{if(demo){demo.seek(0);demo.paused=false;sync()}}
  $('freeze').onclick=()=>{if(demo){demo.paused=!demo.paused;sync()}}
  $('seek').oninput=()=>{if(demo){demo.seek(Number($('seek').value)*demo.total/1000);sync()}}
  try{$('wait').checked=bd2Store.getItem('bd2:wait')!=='0'}catch{}
  $('wait').onchange=()=>{try{bd2Store.setItem('bd2:wait',$('wait').checked?'1':'0')}catch{}}
  $('locate').onclick=()=>{
    const t=DatingAuthor.current(c)
    if(!t||demo||!c.live(t.p))return
    cancel()
    const pos=c.position(t.p)
    cam.pin=pos;cam.moved=true
    cam.dx=pos.x;cam.dy=pos.y
    layoutView()
    refresh()
  }
  function longList(){
    const clips=DatingPreview.singles(c)
    $('long').hidden=!clips.length
    label('long-count',clips.length)
    $('long-list').replaceChildren(...clips.map(t=>{
      const btn=document.createElement('button')
      const l=document.createElement('span'),r=document.createElement('span')
        l.textContent=(t.p.badge||t.p.num)+' · '+(t.p.clipLabel||t.name)
      r.textContent=t.duration.toFixed(1)+' s'
      btn.append(l,r);btn.title=t.name
      btn.onclick=()=>playPreview([{name:t.name,duration:t.duration,step:0}])
      btn.onpointerenter=()=>{hoverRow={steps:[t]}}
      btn.onpointerleave=()=>{hoverRow=null}
      return btn
    }))
  }
  let panelKey=null,timer=0,lastUI=0,epoch=0,pendingStage=null,previousTitle=''
  const status=s=>{label('warn',s);$('warn').hidden=!s}
  function message(s){
    clearTimeout(timer)
    toast.textContent=s;toast.hidden=false
    timer=setTimeout(()=>toast.hidden=true,2400)
  }
  function log(s){
    const el=document.createElement('li')
    el.textContent=s
    $('log').prepend(el)
    while($('log').childElementCount>10)$('log').lastElementChild.remove()
  }
  const events={log,sound:preload.onClip,warn:s=>{log(s);message(s)},next:(stage,tool)=>go(stage,tool,true)}
  const enabled=()=>!!c
  const describe=model=>{
    if(!model?.skeletonUrl)return null
    const desc=R.identify(model.skeletonUrl)
    if(!desc)return null
    return DatingManifest.describe(desc,model)
  }
  const dispose=source=>source?.model.textures.forEach(t=>t.dispose())
  function loaded(entries,keep=false){
    sources=entries.map(describe).filter(Boolean)
    primary=sources[0]
    cam=null
    $('mode').value='mod'
    $('open').hidden=!primary
    if(!primary)return
    label('number','#'+String(primary.id).padStart(2,'0'))
    if((keep||$('auto').checked)&&primary.stages.length && !superposition)open()
  }
  function open(){
    if(!primary||c||isExporting)return
    if(!primary.stages.length){message(tr('找不到这套约会的待机动画。','No matching idle animation.'));return}
    previousTitle=getById('spine-version').textContent
    $('log').replaceChildren()
    $('panel').hidden=marks.hidden=false
    document.body.classList.add('dating')
    isDragging=false
    go(primary.stages[0])
    if(primary.program&&!primary.program.middle&&primary.program.base!==primary.url){$('log').replaceChildren();go(1);return}
    // The manager recursively visits paired folders in reverse order. Start the story
    // at the first part, keeping part 2 usable if its counterpart is absent.
    if(!primary.program&&!primary.stages.includes(1) && R.part(primary.id,primary.stages[0])===2 &&
       /^illust_dating\d+_2$/i.test(decodeURIComponent(primary.url.split('/').at(-2)))) go(1)
  }
  function close(){
    stopDemo();hoverRow=null
    ++epoch
    if(!c)return
    cancel()
    dispose(extra)
    sheet=null
    $('moves').replaceChildren()
    extra=null;c=null;active=[];busy=false;pendingStage=null
    $('panel').hidden=marks.hidden=toast.hidden=true
    fill.clear()
    document.body.classList.remove('dating','immersive');preload.stopVoice()
    getById('spine-version').textContent=previousTitle
    clearTimeout(timer)
    overlay.clearRect(0,0,marks.width,marks.height)
  }
  function lookup(stage){
    return [primary,extra,...sources].find(s=>s?.id===primary.id&&s.program===primary.program&&s.stages.includes(stage))
  }
  // Only look in the exact folder or an explicitly paired folder name, never another Mod.
  function candidates(stage){
    if(primary.program)return [primary.program.book.get(stage).owner]
    const {url,id,ext}=primary,folder=dirOf(url),part=R.part(id,stage)
    const parent=folder.slice(0,-1),name=decodeURIComponent(parent.split('/').pop())
    const sibling=name.toLowerCase()==='illust_dating'+id+'_'+(3-part)
      ? 'illust_dating'+id+'_'+part
      : name.replace(/(分段\s*|part[ _-]*)[12]$/i,(_,prefix)=>prefix+part)
    const dirs=[folder]
    if(sibling!==name)dirs.push(dirOf(parent)+encodeURIComponent(sibling)+'/')
    return dirs.flatMap(dir=>[ext,ext.toLowerCase()==='skel'?'json':'skel'].map(e=>dir+'illust_dating'+id+'_'+part+'.'+e))
  }
  async function readPart(url,stage,serial){
    const desc=R.identify(url)
    if(!desc || desc.id!==primary.id || (!primary.program&&desc.suffix&&+desc.suffix!==R.part(desc.id,stage)))
      throw Error(tr('请选择同一套约会的另一段。','Choose the matching part for this date.'))
    const r=await fetch(url)
    if(!r.ok)return null
    const atlasUrl=url.replace(/\.(json|skel)$/i,'.atlas'),atlas=await fetch(atlasUrl)
    if(!atlas.ok)throw Error(tr('配套分段缺少图集。','The companion atlas is missing.'))
    const binary=/\.skel$/i.test(url)
    const raw=binary?new Uint8Array(await r.arrayBuffer()):await r.json()
    if(serial!==epoch)return null
    const built=await SpineRuntime.build(cv,{alpha:true,preserveDrawingBuffer:true},await atlas.text(),raw,binary,name=>{
      if(serial!==epoch)throw Error('Cancelled')
      const parts=name.split(/[\\/]/)
      if(parts.some(n=>n==='..'||!n||n.includes(':')))throw Error('Invalid texture path')
      return loadTex(dirOf(atlasUrl)+parts.map(encodeURIComponent).join('/'))
    })
    await prepareLabels([built])
    built.skeletonUrl=url
    built.datingProgram=primary.program
    const source=describe(built)
    if(serial!==epoch){dispose(source);return null}
    if(!source.stages.includes(stage)){
      dispose(source)
      throw Error(tr('所选文件没有目标待机动画。','The selected file lacks this idle.'))
    }
    return source
  }
  async function pair(stage,tool,enter,manual=null,attachOnly=false){
    const serial=++epoch
    busy=true;active=[];cancel()
    const id=primary.id
    const name=primary.program?decodeURIComponent(primary.program.book.get(stage).owner.split('/').pop()):'illust_dating'+id+'_'+R.part(id,stage)
    status(tr('正在读取 ','Reading ')+name+'…')
    try{
      let found=null
      for(const url of manual?[manual]:candidates(stage)){
        found=await readPart(url,stage,serial)
        if(serial!==epoch)return
        if(found)break
      }
      if(!found&&primary.program)throw Error(tr('未找到作者配套骨架 ','Missing author file ')+name)
      if(!found)throw Error(tr('未找到 ','Missing ')+name+tr('，可在下方选择配套分段。',' — choose the companion part below.'))
      const old=extra
      extra=found
      busy=false
      pendingStage=null
      status('')
      if(!attachOnly)go(stage,tool,enter)
      else populate()
      dispose(old)
    }catch(err){
      if(serial!==epoch)return
      busy=false
      if(!attachOnly)pendingStage={stage,tool,enter}
      status(err.message)
      log(err.message)
    }
  }
  function go(stage,tool=null,enter=false){
    if(!primary||busy)return
    stopDemo();hoverRow=null
    const source=lookup(stage)
    cancel()
    if(!source){
      if(primary.program){
        const def=primary.program.book.get(stage)
        if(!def||[primary,extra].some(s=>s?.url===def.owner)){status(tr('当前骨架缺少 ','Current file lacks ')+(def?.idle||stage));return}
        return pair(stage,tool,enter)
      }
      if(R.part(primary.id,stage))return pair(stage,tool,enter)
      status(tr('当前骨架缺少 ','Current file lacks ')+DB[primary.id][stage].idle)
      return
    }
    pendingStage=null
    c=new DatingSession(source,stage,tool,enter,events,$('mode').value==='mod')
    paused=false;active=[]
    status('')
    log(tr('阶段 ','Stage ')+(c.g.displayNumber||c.g.label||stage)+' · '+c.g.idle+' · '+R.toolName(c.tool))
    if(c.playing?.lock)log(tr('入场 · ','Entrance · ')+c.playing.name)
    syncView();populate();liteMenus()
  }
  function populate(){
    if(!c)return
    const {source,tool,stage,id}=c
    const {model}=source
    getById('spine-version').textContent='Spine '+model.version
    const folder=decodeURIComponent(source.url.split('/').at(-2))
    const depth=primary.program&&primary.program.author!==primary.program.base&&/^[AB][ _-]/i.test(folder)?3:/^illust_dating\d+_[12]$/i.test(folder)?3:2
    $('file').title=decodeURIComponent(source.url.split('/').slice(-depth).join('/'))
    label('file',preload.title||$('file').title.split('/')[0]+'  ·  #'+String(id).padStart(2,'0'))
    const program=primary.program
    const stages=program?[...program.book.keys()]:Object.keys(DB[id]).map(Number)
    $('stages').classList.toggle('named',!!program)
    $('stages').classList.toggle('numbered',!!c.g.displayNumber)
    $('stages').replaceChildren(...stages.map(k=>{
      const def=program?program.book.get(k):DB[id][k]
      const a=document.createElement('button')
      a.textContent=program?.middle?(def.displayNumber||tr('阶段 ','Stage ')+k):def.displayNumber?tr('阶段 ','Stage ')+def.displayNumber:
        def.label||(program&&program.base!==program.author?'A'+k:stages.length<4?tr('阶段 ','Stage ')+k:k)
      a.className=+k===stage?'on':lookup(+k)?'':'other'
      a.title=(def.label?def.label+' · ':'')+def.idle+tr(' · 从本阶段重新开始',' · Restart here')
      a.onclick=()=>go(+k)
      return a
    }))
    $('parts').hidden=!!program||!R.part(id,stage)
    $('mode').options[0].textContent=sources[0]?.program?tr('作者配置','Author rules'):tr('Mod 自适应','Adapt to Mod')
    const other=extra||sources.find(s=>s!==primary&&s.id===id)
    $('pair').disabled=source!==primary
    label('paired',other?other.name:tr('自动匹配同目录或相邻的配套分段。','Matching files are located at the transition.'))
    if(other)$('paired').title=decodeURIComponent(other.url.split('/').slice(-2).join('/'))
    $('tool-row').hidden=c.tools.length<=1
    menu('tool',c.tools.map(([v,name])=>[v,R.toolName(v)+(name?' · '+name:'')]),tool)
    hoverRow=null
    sheet=DatingMoves.mount(c,$('moves'),selectRoute,playPreview,row=>{hoverRow=row})
    longList()
    $('moves').classList.toggle('has-author',sheet.rows.some(r=>r.lesson))
    label('total',sheet.rows.length?(c.g.wilMenu?tr('定制 ','Custom ')+sheet.rows.filter(r=>r.lesson).length+' / ':'')+sheet.rows.length+tr(' 条',''):'')
    $('move-tip').hidden=!sheet.rows.some(row=>row.track)
    $('shortcuts').open=!sheet.rows.length
    const points=c.pts.filter(p=>p.tool===c.tool)
    const variants=points.filter(p=>p.extraMix&&p.mix.length>(p.action?2:1)).flatMap(p=>
      p.mix.slice(p.action?1:0).filter(n=>c.clip(n)).map(n=>[n,p.num+'  ·  '+n]))
    $('variant-row').hidden=!variants.length
    menu('variant',[['',tr('自动轮换','Cycle variants')],...variants],c.variant)
    const changed=points.filter(p=>p.added||p.alias||p.followBone||p.extraMix)
    const details=changed.map(p=>{
      const clips=p.replaced?.length?[p.replaced.join('/')+' → '+p.mix.join('/')]:p.extraMix||[]
      return (p.badge||p.num)+' · '+[p.added?p.key:'',p.alias,p.followBone,...clips].filter(Boolean).join(' / ')
    })
    label('adapted',details.length?[tr('当前工具的扩展绑定','Extra bindings for this tool'),...details].join('\n'):'')
    $('editor').hidden=!c.adaptive
    updateEditor()
    menu('skin',model.data.skins.map(s=>[s.name,s.name]),c.skin)
    const clips=model.data.animations.filter(a=>c.g.authored?c.pts.some(p=>p.mix.includes(a.name)||p.motion===a.name):new RegExp('^(mix|motion)'+stage+'_','i').test(a.name))
    menu('clips',clips.map(a=>[a.name,a.name+'  /  '+a.duration.toFixed(2)+' s']))
    const warning=c.missingSkin?tr('缺少皮肤 ','Missing skin ')+c.missingSkin+tr('，暂用 ',' → ')+c.skin:''
    const missing=c.missing.length?tr('无法绑定：','Unavailable: ')+c.missing.join(', '):''
    const info=program?program.marker+' · '+program.bound+tr(' 条定义',' definitions')+(program.problems.length?tr(' · 未识别 ',' · Unrecognized ')+program.problems.join(', '):''):''
    label('status',[c.g.displayNumber&&tr('阶段 ','Stage ')+c.g.displayNumber,source.name,info,missing].filter(Boolean).join(' · '))
    if(!pendingStage&&!busy)status([warning,c.missing.length?tr('部分触点或动作缺失，详见下方检查。','Some points or clips are missing. See Inspect. '):''].filter(Boolean).join(' '))
    panelKey=null
    label('info','')
    sync()
  }
  function updateEditor(){
    if(!c?.adaptive||!$('editor').open)return
    const pts=c.g.pts.filter(p=>p.tool===c.tool&&(p.n||p.target)&&!(p.action===2&&!p.target&&!p.dest))
    const options=pts.map(p=>[p.key,(p.manual?'* ':'')+p.num+' · '+p.key])
    // Keep obsolete overrides removable even if a later revision deleted the bone.
    for(const entry of c.edits){
      if(entry.tool===c.tool&&!pts.some(p=>p.key===entry.key))
        options.push([entry.key,'* '+entry.key+tr('（失效）',' (stale)')])
    }
    menu('point',[...options,['',tr('+ 新增点按','+ Add a tap')]])
    const list=c.sk.data.bones.filter(b=>/point|touch|drag|aux|case/i.test(b.name))
    menu('bones',[['',tr('从触点骨骼中选择','Choose a point bone')],...list.map(b=>[b.name,b.name])])
    $('bones').onchange=()=>{
      if($('bones').value)$('bone').value=$('bones').value
    }
    choosePoint()
  }
  function choosePoint(){
    if(!c?.adaptive)return
    const key=$('point').value
    const p=c.g.pts.find(q=>q.key===key&&q.tool===c.tool)
    const old=c.edits.find(q=>q.key===key&&q.tool===c.tool)
    $('bones').value=''
    $('bone').value=old?.bone||p?.alias||p?.key||''
    $('bone').placeholder=tr('输入骨骼名称','Type a bone name')
    const allow=!key||DatingMod.simple(p)
    $('action').disabled=!allow
    const options=(!key||p?.custom)?[['',tr('选择要播放的动作','Choose animation')]]:[['',tr('保留原互动','Keep interaction')]]
    if(allow)for(const a of c.sk.data.animations){
      if(a.timelines.length)options.push([a.name,a.name])
    }
    menu('action',options,old?.clip||'')
    $('undo').disabled=!old
  }
  function savePoint(remove){
    if(!c?.adaptive||busy||c.playing?.lock)return
    const key=$('point').value
    try{
      DatingMod.write(c,key,$('bone').value.trim(),$('action').value,remove)
    }catch(e){message(e.message);return}
    go(c.stage,c.tool)
    log(remove?tr('已撤销此项校正','Removed override'):tr('已保存触点校正','Saved point adjustment'))
    refresh()
  }
  $('editor').ontoggle=updateEditor
  $('point').onchange=choosePoint
  $('store').onclick=()=>savePoint(false)
  $('undo').onclick=()=>savePoint(true)
  function sync(){
    if(!c)return
    const a=c.playing,g=c.g.gauge,p=c.last,r=p&&c.counters.get(p.key)
    const max=g?g.range[1]:p&&R.rapid(p)?R.repeatGoal(c,p):c.id===3&&c.stage===1?10:0
    let v=g?c.value:r&&(r.hits>=max&&a?.point===p||performance.now()-r.at<=p.reset*1000)?r.hits:0
    $('progress').hidden=!max
    if(max){
      label('meter',g?tr('互动进度','Gauge'):tr('本轮连点','Streak'))
      label('score',Math.min(v,max)+' / '+max)
      $('bar').style.width=(100*v/max)+'%'
    }
    label('guide',sheet.sync(active,busy,demo))
    if(demo){
      label('time',demo.time.toFixed(1)+' / '+demo.total.toFixed(1)+' s')
      label('freeze',demo.paused?tr('继续','Play'):tr('暂停','Pause'))
      $('seek').value=Math.round(demo.time/demo.total*1000)
    }
    const aim=DatingAuthor.current(c)
    $('locate').hidden=demo!=null||!aim||!c.available(aim.p)||!c.live(aim.p)||!DatingAuthor.ready(c)||active.some(p=>p.key===aim.p.key&&!p.edge)
    $('tool').value=String(DatingAuthor.tool(c))
    $('tool').disabled=!!c.lesson&&DatingAuthor.tool(c)!==c.tool
    $('long-list').inert=busy||!!a?.lock
    $('untrack').hidden=!c.focus
    $('untrack').disabled=busy||!!a?.lock
    label('ani',demo?demo.item.name:a?c.g.idle+' + '+a.name:c.g.idle)
    label('clock',demo?(demo.index+1)+' / '+demo.parts.length:a?(a.loop?a.entry.trackTime%a.entry.animation.duration:Math.min(a.entry.trackTime,a.entry.animation.duration)).toFixed(2)+' / '+a.entry.animation.duration.toFixed(2)+' s':tr('循环','Loop'))
    label('pause',(demo?demo.paused:paused)?tr('继续','Resume'):tr('暂停','Pause'))
    $('pan').classList.toggle('on',pan)
    for(const key of ['tool','skin','sample','idle','mode','variant','store'])$(key).disabled=busy||!!a?.lock||!!demo||key==='tool'&&!!c.lesson&&DatingAuthor.tool(c)!==c.tool
    if(!$('clips').value)$('sample').disabled=true
    label('count',active.length)
    const key=active.map(p=>p.key+(p.goal?'*':'')+(p.fresh?'+':'')).join(' ')
    if(key===panelKey)return
    panelKey=key
    const buttons=active.slice().sort((a,b)=>Number(b.goal)-Number(a.goal)||a.num-b.num).map(p=>{
      const el=document.createElement('button')
      el.className=p.goal?'gold':p.fresh?'fresh':''
      if(p.added||p.extraMix||p.followBone||p.alias)el.classList.add('extra')
      const score=p.scores?.[0]||p.successScore
      el.textContent=(p.action?tr('拖 ','Drag '):p.hold?tr('按 ','Hold '):tr('点 ','Tap '))+(p.badge||p.num)+(p.hold?' · '+p.hold+'s':'')+(score?' '+(score>0?'+':'')+score:'')
      el.title=describePoint(p)
      el.onpointerenter=()=>label('info',el.title)
      el.onclick=()=>{
        if(paused||busy||input || !active.some(v=>v.key===p.key))return
        if(p.action||p.hold){
          message(tr('请在画面上操作 ','Use the marker on the canvas: ')+p.num+(p.hold?' · '+p.hold+' s':''))
          return
        }
        c.act(p,performance.now())
        refresh()
      }
      return el
    })
    $('spots').replaceChildren(...buttons)
  }
  function describePoint(p){
    const result=p.target?R.motion(p)+tr(' → 阶段 ',' → stage ')+(p.targetName||p.target):p.mix.join(' / ')
    return (p.alias||p.key)+(p.hold?tr(' · 保持 ',' · Hold ')+p.hold+' s':'')+' · '+result
  }

  const frames={
    1:[-100,-300,3910,3780],2:[0,60,3420,2250],3:[0,0,2240,2730],
    4:[130,-180,2830,2860],5:[0,-150,2570,3200],6:[0,250,2400,3210],
    7:[0,-40,2980,2440],8:[0,0,3640,2090],14:[-68,-350,2510,3250],
    17:[0,-130,3190,2490],18:[0,-390,3180,4150],19:[100,-180,3520,2900]
  }
  function layoutView(){
    DatingView.layout(cam,marks.clientWidth,marks.clientHeight)
    const v=Math.round(cam.z*100)
    if($('zoom').valueAsNumber!==v)$('zoom').value=v
    label('zoom-num',v+'%')
    $('less').disabled=cam.z<=cam.min
    $('more').disabled=cam.z>=cam.max
  }
  function syncView(reset=false){
    const frame=frames[c.id]||[0,0,2740,3050]
    if(reset||!cam||cam.id!==c.id){
      cam=DatingView.create(c.id,frame)
      pan=false
    }
    cam.box=DatingView.bounds(c,frame)
    layoutView()
  }
  function fit(){syncView(true)}
  const scale=()=>cam.s
  const project=(x,y)=>({x:marks.clientWidth/2+(x-cam.x)*scale(),y:marks.clientHeight/2-(y-cam.y)*scale()})
  // A local rectangle is transformed with the bone. Retain the original
  // hit target on degenerate or tiny poses and never move edge shortcuts.
  function area(b,size){
    if(!b||!size)return null
    const z=scale(),ax=b.a,ay=-b.c,bx=b.b,by=-b.d
    const u=Math.hypot(ax,ay),v=Math.hypot(bx,by)
    if(u<.001||v<.001)return null
    const width=Math.max(15,size[0]*z*.5*R.clamp(u,.5,1.8))
    const height=Math.max(15,size[1]*z*.5*R.clamp(v,.5,1.8))
    const a=ax/u,b1=ay/u,c1=bx/v,d=by/v,det=a*d-b1*c1
    if(Math.abs(det)<.08)return null
    return {gap:(x,y)=>Math.hypot(Math.max(0,Math.abs((d*x-c1*y)/det)-width),Math.max(0,Math.abs((a*y-b1*x)/det)-height)),
      outline:(o,x,y)=>{o.save();o.translate(x,y);o.transform(a,b1,c1,d,0,0)
        o.strokeStyle='#90ead1ad';o.setLineDash([4,4]);o.lineWidth=1.5
        o.strokeRect(-width,-height,2*width,2*height);o.restore()}}
  }
  function goals(p,x,y){
    return R.endpoints(p,c.sk).map(v=>{
      const q=project(v.x,v.y),dx=q.x-x,dy=q.y-y
      const norm=Math.hypot(dx,dy)||1
      const cap=Math.max(30,Math.min(p.author?norm:225,
        dx>0?(marks.clientWidth-x-19)*norm/dx:dx<0?(x-19)*norm/-dx:500,
        dy>0?(marks.clientHeight-y-19)*norm/dy:dy<0?(y-19)*norm/-dy:500))
      const k=R.clamp(norm,Math.min(51,cap),cap)/norm
      const zone=p.author&&p.radius&&p.dest.length===1?area(c.sk.findBone(p.dest[v.index].parent),v.size):null
      return {dx:dx*k,dy:dy*k,index:v.index,boxGap:zone?.gap,zone,slack:Math.min(...v.size)*scale()*.48}
    })
  }
  function collect(){
    active=[]
    if(busy||!c||demo||c.playing?.lock||c.playing?.sample)return
    // A selected tap can be live but cropped by background fill. Pin a shortcut
    // to the edge only for the actual next tap. Never move drag origins.
    const peek=!c.focus&&hoverRow?.steps.find(t=>c.available(t.p)&&c.live(t.p))?.p
    const path=peek?[{key:peek.key}]:DatingMod.plan(c)
    const width=marks.clientWidth,height=marks.clientHeight
    for(const p of c.pts){
      const at=c.position(p)
      if(!c.available(p)||!c.live(p))continue
      const aim=DatingAuthor.current(c)
      if(aim&&aim.p.key===p.key&&!DatingAuthor.ready(c))continue
      let {x,y}=project(at.x,at.y)
      let edge=null
      const menu=p.menuRow!=null,autopin=!c.focus&&(menu||p.specialTap)
      const pad=menu||p.specialTap?21:0
      if(x<pad||y<pad||x>width-pad||y>height-pad){
        if(p.action||p.hold||(!autopin&&!path?.some(s=>s.key===p.key))||width<50||height<50)continue
        const tx=R.clamp(x,24,width-24)
        // The four menu buttons can all be above the crop at high zoom.
        // Keep their vertical order instead of stacking them on one pixel.
        const spacing=Math.min(52,(height-48)/3)
        const ty=menu?R.clamp(y,24+p.menuRow*spacing,height-24-(3-p.menuRow)*spacing):R.clamp(y,24,height-24)
        edge={angle:Math.atan2(y-ty,x-tx)}
        x=tx;y=ty
      }
      const fresh=c.hidden.has(p.key)||(c.graph?!c.graph.idle.has(p.key):!!p.before?.includes(c.playing?.name))
      const zone=p.author&&!edge?area(DatingMod.bone(p,c.id),p.size):null
      active.push({...p,x,y,edge,zone,r:edge?17:R.clamp(Math.min(...p.size)*scale()*.45,16,46),fresh})
    }
    const gold=peek?new Set([peek.key]):R.highlights(c,active)
    active=active.filter(p=>!p.edge||gold.has(p.key)||!c.focus&&(p.menuRow!=null||p.specialTap))
    for(const p of active)p.goal=gold.has(p.key)
    active.sort((a,b)=>Number(a.goal)-Number(b.goal)||Number(a.fresh)-Number(b.fresh))
  }
  const pi=Math.PI
  function circle(x,y,r){overlay.beginPath();overlay.arc(x,y,r,0,2*pi)}
  function arrow(x,y,d){
    const o=overlay,X=x+d.dx,Y=y+d.dy,a=Math.atan2(d.dy,d.dx)
    o.save();o.strokeStyle='#ffda9b';o.lineWidth=2.5;o.shadowColor='#23150d';o.shadowBlur=4
    o.setLineDash([5,5]);o.beginPath();o.moveTo(x,y);o.lineTo(X,Y);o.stroke();o.setLineDash([])
    circle(X,Y,15);o.stroke();o.translate(X,Y);o.rotate(a);o.beginPath()
    o.moveTo(-4,-6);o.lineTo(3,0);o.lineTo(-4,6);o.stroke();o.restore()
  }
  function targets(p,x,y,list,selected=-1){
    if(list.length<=3){for(const v of list)arrow(x,y,v);return}
    const o=overlay
    const ring=DatingMod.plan(c)?.find(s=>s.key===p.key)?.ring??(c.id===21&&c.stage===1?20:0)
    for(const v of list){
      const focus=v.index===selected, guide=v.index===ring-1
      if(!input&&!guide)continue
      const X=x+v.dx,Y=y+v.dy
      o.save()
      o.fillStyle=focus?'#236758':guide?'#684522':'#26313be6'
      o.strokeStyle=focus?'#91edd8':guide?'#ffe3aa':'#c0d6e4'
      o.lineWidth=focus||guide?2:1
      circle(X,Y,focus||guide?13:10);o.fill();o.stroke()
      o.textAlign='center';o.textBaseline='middle';o.font='bold 11px Segoe UI, sans-serif'
      o.fillStyle='#fff';o.fillText(v.index+1,X,Y)
      o.restore()
    }
  }
  function paint(now){
    const w=cv.clientWidth,h=cv.clientHeight,d=Math.min(2,devicePixelRatio||1)
    if(!w||!h)return
    if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)||marks.width!==cv.width||marks.height!==cv.height){
      cv.width=marks.width=Math.round(w*d)
      cv.height=marks.height=Math.round(h*d)
    }
    layoutView()
    const {renderer,ctx,pma}=c.source.model
    const gl=ctx.gl
    gl.viewport(0,0,cv.width,cv.height)
    const extend=$('cover').checked
    fill.draw(cam,w,h,extend)
    if(extend||getById('bg-transparent').checked)gl.clearColor(0,0,0,0)
    else gl.clearColor(...[1,3,5].map(i=>parseInt(colorInput.value.substr(i,2),16)/255),1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    const camera=renderer.camera
    camera.setViewport(cv.width,cv.height);camera.zoom=1/(scale()*d)
    camera.position.x=cam.x;camera.position.y=cam.y;camera.update()
    renderer.begin();renderer.drawSkeleton(demo?demo.sk:c.sk,pma);renderer.end()
    const o=overlay
    o.setTransform(d,0,0,d,0,0);o.clearRect(0,0,w,h)
    collect()
    const hints=$('hints').value
    if(hints==='off'&&!input)return
    if(demo){
      const t=demo.row?.steps[demo.item.step]
      if(t){
        const b=demo.sk.findBone(t.p.alias||t.p.key)
        if(b&&DatingMod.live(b,c.id,t.p)){
          const v=project(b.worldX,b.worldY)
          o.save();o.lineWidth=2.5;o.strokeStyle='#ffdc95';o.fillStyle='#502d14bd'
          circle(v.x,v.y,16);o.fill();o.stroke();circle(v.x,v.y,22);o.stroke()
          o.font='bold 13px Segoe UI';o.textAlign='center';o.textBaseline='middle';o.fillStyle='white'
          o.fillText(t.p.badge||t.p.num,v.x,v.y);o.restore()
        }
      }
      return
    }
    if(!input)for(const p of active){
      if(p.goal&&p.dest)targets(p,p.x,p.y,goals(p,p.x,p.y))
    }
    if(showAreas&&input?.point?.action)for(const t of input.targets)t.zone?.outline(o,input.sx+t.dx,input.sy+t.dy)
    if(input?.point?.action)targets(input.point,input.sx,input.sy,input.targets,input.hit?input.index:-1)
    for(const p of active){
      if(hints==='off'||hints==='next'&&!p.goal&&(!p.fresh||c.focus))continue
      if(c.focus&&!p.goal&&active.some(q=>q.goal&&Math.hypot(p.x-q.x,p.y-q.y)<31))continue
      if(showAreas){
        if(p.zone)p.zone.outline(o,p.x,p.y)
        else {o.save();o.strokeStyle='#9df7dc85';o.setLineDash([4,4]);o.lineWidth=1.25;circle(p.x,p.y,p.r);o.stroke();o.restore()}
      }
      const r=p.goal?15:12
      o.save();o.translate(p.x,p.y);o.shadowBlur=5;o.shadowColor='#000b';o.lineWidth=p.goal?2.2:1.5
      o.strokeStyle=p.goal?'#ffd089':p.fresh?'#f4f3ff':'#91edd8'
      o.fillStyle=p.goal?'#53311ef5':'#0b2329d9'
      if(p.action){
        o.beginPath();o.moveTo(0,-r-4);o.lineTo(r+4,0);o.lineTo(0,r+4);o.lineTo(-r-4,0);o.closePath()
      }else circle(0,0,r)
      o.fill();o.stroke();o.shadowBlur=0;o.textAlign='center';o.textBaseline='middle';o.fillStyle='#fff'
      o.font='bold 12px Segoe UI, sans-serif';o.fillText(p.badge||p.num,0,.6)
      if(p.edge){
        o.save();o.rotate(p.edge.angle);o.fillStyle='#ffda9b'
        o.beginPath();o.moveTo(24,0);o.lineTo(17,-5);o.lineTo(17,5);o.fill()
        o.restore()
      }else if(p.fresh||p.hold){
        o.fillStyle=p.goal?'#ffdb9d':'#defaf7';circle(r,-r,7);o.fill()
        o.fillStyle='#182229';if(p.hold){
          o.beginPath();o.moveTo(r,-r-4);o.lineTo(r,-r);o.lineTo(r+3,-r+2)
          o.strokeStyle='#182229';o.lineWidth=1.6;o.stroke()
        }else o.fillText('+',r,-r)
      }
      if(p.goal){
        o.lineWidth=2.4;o.strokeStyle='#ffe390';o.shadowColor='#7e4518';o.shadowBlur=5
        circle(0,0,r+7+2.5*Math.sin(now*.006));o.stroke()
        if(c.focus||hoverRow){
          o.fillStyle='#ffe39f';o.beginPath()
          o.moveTo(-6,-34);o.lineTo(6,-34);o.lineTo(0,-26);o.closePath();o.fill()
          const t=DatingAuthor.current(c)
          if(t&&!p.dest){
            const text=t.text
            o.font='bold 12px "Microsoft YaHei UI", sans-serif'
            const width=o.measureText(text).width+16
            const x=R.clamp(p.x,width/2+4,w-width/2-4)-p.x,y=p.y>66?-50:46
            o.beginPath();o.roundRect(x-width/2,y-11,width,22,6);o.fill()
            o.fillStyle='#322510';o.shadowBlur=0;o.fillText(text,x,y)
          }
        }
      }
      o.restore()
    }
    if(input?.point){
      const u=input
      const {frac,ready,remaining,cue}=R.feedback(u,performance.now())
      o.save()
      if(u.targets.length||u.point.hold){
        o.lineWidth=4;o.strokeStyle='#141f2966';circle(u.x,u.y,23);o.stroke()
      }
      o.strokeStyle=ready?'#9dffd8':'#ffe6b6';o.lineWidth=4
      o.beginPath();o.arc(u.x,u.y,23,-pi/2,2*pi*frac-pi/2);o.stroke()
      if(cue||remaining){
        const text=cue?tr('松开','Release'):tr('保持 ','Hold ')+(Math.ceil(remaining*10)/10).toFixed(1)+' s'
        o.font='bold 12px "Microsoft YaHei UI", sans-serif'
        o.textAlign='center';o.textBaseline='middle'
        const width=o.measureText(text).width+18
        const x=R.clamp(u.x,width/2+4,w-width/2-4),y=R.clamp(u.y<61?u.y+43:u.y-43,13,h-13)
        o.fillStyle=cue?'#9dffd8':'#ffe6b6';o.beginPath();o.roundRect(x-width/2,y-11,width,22,7);o.fill()
        o.fillStyle='#142922';o.fillText(text,x,y)
      }
      o.restore()
    }
  }
  function refresh(){collect();sync()}
  function frame(now,dt){
    try{
      const delta=dt*Number($('speed').value)
      if(demo){
        if(!demo.paused&&!demo.advance(delta))stopDemo()
      }else if(!paused&&!busy){
        c.waitingStep=false
        let left=delta
        const old=c
        do{
          if($('wait').checked&&c.lesson&&!input&&DatingAuthor.nextReady(c)){
            c.waitingStep=true;break
          }
          const slice=c.lesson&&$('wait').checked?Math.min(left,.02):left
          c.update(slice,performance.now(),!!input?.point)
          left-=slice
        }while(left>1e-6&&old===c&&!busy)
        if(old===c&&!busy)DatingAuthor.recover(c)
      }
      paint(now)
      if(now-lastUI>65){sync();lastUI=now}
    }catch(e){
      console.error(e)
      close()
      message(tr('互动中止，已返回预览。','Interaction stopped. Returned to preview. ')+e.message)
    }
  }
  function xy(e){const rect=marks.getBoundingClientRect();return [e.clientX-rect.left,e.clientY-rect.top]}
  function hit(x,y){
    let best=null,dist=Infinity
    for(const p of active){
      const r=Math.hypot(p.x-x,p.y-y)
      const rank=r-(p.goal?(c.focus?25:4):0)-(p.fresh?3:0)
      const inside=p.zone?p.zone.gap(x-p.x,y-p.y)<=0:p.author&&!p.edge
        ? Math.abs(x-p.x)<=Math.max(15,p.size[0]*scale()*.5)&&Math.abs(y-p.y)<=Math.max(15,p.size[1]*scale()*.5)
        : r<=p.r
      if(inside&&rank<dist){best=p;dist=rank}
    }
    return best
  }
  marks.onpointerdown=e=>{
    if(input||!c||busy||e.button>1)return
    const [x,y]=xy(e),p=pan||e.button===1?null:hit(x,y)
    if(p&&paused){message(tr('请先继续播放。','Resume playback first.'));return}
    const targets=p?goals(p,x,y):[]
    if(p?.dest&&!targets.length){message(tr('找不到拖动目标骨骼。','Drag target bone missing.'));return}
    marks.setPointerCapture(e.pointerId)
    input={id:e.pointerId,point:p,x,y,sx:x,sy:y,cx:cam.x,cy:cam.y,
      since:p&&!p.action?performance.now():null,targets,progress:0,index:0}
    if(!p){marks.style.cursor='grabbing';return}
    label('info',describePoint(p))
    if(p.action)c.drag(p,{hit:false,progress:0,i:0})
    else if(p.holdType===2&&c.clip(p.loops?.[0]))c.play(p.loops[0],{loop:true,point:p})
  }
  function move(e){
    if(!c||busy)return
    const [x,y]=xy(e),u=input
    if(!u){
      const p=hit(x,y)
      marks.style.cursor=pan?'grab':p?(p.action?'grab':'pointer'):'move'
      if(p&&!pan)label('info',describePoint(p))
      return
    }
    if(u.id!==e.pointerId)return
    u.x=x;u.y=y
    const dx=x-u.sx,dy=y-u.sy,p=u.point
    if(!p){
      cam.moved=true
      cam.dx=u.cx-dx/scale();cam.dy=u.cy+dy/scale()
      layoutView()
      if(cam.dx!==cam.x){u.cx=cam.x;u.sx=x}
      if(cam.dy!==cam.y){u.cy=cam.y;u.sy=y}
      cam.dx=cam.x;cam.dy=cam.y
      return
    }
    if(!p.action){
      if(!p.slide&&Math.hypot(dx,dy)>Math.max(22,p.r))u.since=null
      else if(u.since==null)u.since=performance.now()
      return
    }
    const q=R.gesture(dx,dy,u.targets,p,scale())
    if(q.hit&&(!u.hit||q.i!==u.index))u.since=performance.now()
    if(!q.hit)u.since=null
    u.index=q.i;u.hit=q.hit;u.progress=q.progress
    c.drag(p,q)
  }
  marks.onpointermove=move
  marks.onpointerup=e=>{
    if(!c||!input||e.pointerId!==input.id)return
    move(e)
    const u=input,p=u.point,now=performance.now()
    input=null
    if(!p){marks.style.cursor='grab';return}
    if(!c.available(p)){c.rest();message(tr('触点条件已变化。','Point conditions changed.'));return}
    const {held}=R.feedback(u,now)
    if(p.tap&&Math.hypot(u.x-u.sx,u.y-u.sy)<12){
      c.rest();c.play(p.tap,{point:p})
    }else if(!p.action && u.since==null){
      if(c.playing?.loop)c.rest()
      message(tr('已移出触点。','Moved outside the point.'))
    }else if(p.action&&!u.hit || p.hold&&p.target&&!held){
      c.fail(p,u.index)
      message(u.hit||!p.action?tr('保持时间不足。','Hold a little longer.'):p.dest?tr('请拖到目标环内松开。','Release inside the target ring.'):tr('请按住并拖动。','Press and drag.'))
    }else c.act(p,now,held,u.index)
    refresh()
  }
  function cancel(){
    if(input?.point&&(input.point.action||c?.playing?.loop))c?.rest()
    input=null
  }
  marks.onpointercancel=cancel
  marks.onlostpointercapture=e=>{if(input?.id===e.pointerId)cancel()}
  function zoomBy(factor,x=marks.clientWidth/2,y=marks.clientHeight/2){
    if(!cam||!c||input||busy)return
    DatingView.zoom(cam,marks.clientWidth,marks.clientHeight,x,y,factor)
    layoutView();refresh()
  }
  marks.onwheel=e=>{
    e.preventDefault()
    if(!e.deltaY)return
    const offset=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?120:1)
    zoomBy(Math.exp(-R.clamp(offset,-360,360)*.0011),...xy(e))
  }
  $('less').onclick=()=>zoomBy(1/1.2)
  $('more').onclick=()=>zoomBy(1.2)
  $('zoom').oninput=()=>{if(cam)zoomBy($('zoom').valueAsNumber/(100*cam.z))}
  $('cover').onchange=()=>{
    try{bd2Store.setItem('bd2:dating:extend',$('cover').checked?'1':'0')}catch{}
  }
  try{$('cover').checked=bd2Store.getItem('bd2:dating:extend')!=='0'}catch{}
  window.addEventListener('blur',cancel)
  $('open').onclick=open
  $('close').onclick=close
  $('reset').onclick=()=>{if(!busy){$('log').replaceChildren();go(lookup(1)?1:primary.stages[0])}}
  $('mode').onchange=()=>{
    if(!c||busy)return
    const mode=$('mode').value
    if(sources[0]?.program){
      dispose(extra);extra=null
      const original=sources[0]
      primary=mode==='mod'?original:DatingManifest.describe(original,original.model,null)
      if(!primary.stages.length){primary=original;$('mode').value='mod';message(tr('此骨架需要作者配置。','This skeleton needs author rules.'));return}
      go(primary.stages[0])
      if(primary.program&&!primary.program.middle&&primary.program.base!==primary.url)go(1)
    }else go(c.stage,c.tool)
    log($('mode').selectedOptions[0].textContent)
    refresh()
  }
  function selectRoute(row){
    if(!c||busy||c.playing?.lock)return
    stopDemo();hoverRow=null
    if(row&&$('hints').value==='off')$('hints').value='next'
    if(row){paused=false;pan=false}
    DatingAuthor.select(c,row)
    c.variant=$('variant').value=''
    refresh()
  }
  $('untrack').onclick=()=>selectRoute('')
  $('variant').onchange=()=>{
    if(!c||busy)return
    c.variant=$('variant').value
    if(c.variant)log(tr('优先使用 ','Prefer ')+c.variant)
    refresh()
  }
  $('tool').onchange=()=>{if(!busy){cancel();c.switchTool(+$('tool').value);syncView();log(R.toolName(c.tool));populate();refresh()}}
  $('skin').onchange=()=>{
    if(busy)return
    cancel()
    const skin=$('skin').value
    const tool=c.tools.find(t=>t[1]===skin)
    c.switchTool(tool?.[0]??c.tool,skin)
    syncView()
    log(tr('皮肤 · ','Skin · ')+skin)
    populate();refresh()
  }
  $('sample').onclick=()=>{
    if(!c||busy||c.playing?.lock)return
    cancel();c.rest(true);paused=false
    c.play($('clips').value,{sample:true})
    log(tr('试播 · ','Inspect · ')+$('clips').value)
    refresh()
  }
  $('idle').onclick=()=>{if(c&&!busy&&!c.playing?.lock){cancel();c.rest(true);refresh()}}
  $('fit').onclick=()=>{cancel();fit();refresh()}
  $('pause').onclick=()=>{cancel();if(demo)demo.paused=!demo.paused;else paused=!paused;sync()}
  $('pan').onclick=()=>{cancel();pan=!pan;sync()}
  $('pair').onclick=async()=>{
     if(busy||!c)return
     const serial=epoch,url=await preload.choose()
     if(!url||!c||busy||serial!==epoch)return
     const missing=Object.keys(DB[c.id]).map(Number).find(i=>!primary.stages.includes(i))
     if(missing)await pair(pendingStage?.stage||missing,pendingStage?.tool,pendingStage?.enter,url,!pendingStage)
  }
  $('pick').onchange=async e=>{
    const file=e.target.files[0]
    e.target.value=''
    if(!file||!c||busy)return
    const serial=epoch
    const url=await preload.resolve(file);if(!url)return
    if(!c||serial!==epoch)return
    const missing=Object.keys(DB[c.id]).map(Number).find(i=>!primary.stages.includes(i))
    if(missing)await pair(pendingStage?.stage||missing,pendingStage?.tool,pendingStage?.enter,url,!pendingStage)
  }
  try{$('auto').checked=bd2Store.getItem('bd2:dating:auto')==='1'}catch{}
  $('auto').onchange=()=>{try{bd2Store.setItem('bd2:dating:auto',$('auto').checked?'1':'0')}catch{message(tr('偏好仅在本次运行生效。','Preference applies to this session only.'))}}
  document.addEventListener('ui-language',()=>{if(c){stopDemo();const clip=$('clips').value;populate();$('clips').value=clip;refresh()}})
  const lite=id=>document.getElementById('lite-'+id)
  let showAreas=false
  function liteMenus(){
    if(!c)return
    const buttons=Array.from($('stages').querySelectorAll('button'))
    lite('stage').replaceChildren(...buttons.map((b,i)=>new Option(b.textContent,i,false,b.classList.contains('on'))))
    lite('stage').onchange=()=>buttons[lite('stage').selectedIndex]?.click()
    lite('tool').replaceChildren(...Array.from($('tool').options,o=>new Option(o.text,o.value,false,o.selected)))
    lite('tool').hidden=$('tool-row').hidden||lite('tool').options.length<2
    lite('tool').onchange=()=>{$('tool').value=lite('tool').value;$('tool').dispatchEvent(new Event('change'));liteMenus()}
  }
  function immerse(){
    if(!c||busy)return
    cancel();document.body.classList.toggle('immersive')
    liteMenus();layoutView();refresh()
  }
  function hints(){$('hints').selectedIndex=($('hints').selectedIndex+1)%3;message($('hints').selectedOptions[0].textContent)}
  $('full').onclick=lite('f').onclick=immerse
  $('voice').onclick=preload.voiceUI
  $('area').onclick=()=>{showAreas=!showAreas;$('area').classList.toggle('on',showAreas)}
  $('silent').onclick=lite('sound').onclick=()=>{const m=preload.toggleMute();$('silent').classList.toggle('on',m);lite('sound').textContent=m?tr('恢复声音','Unmute'):tr('静音','Mute')}
  lite('h').onclick=hints
  lite('fit').onclick=()=>$('fit').click()
  lite('r').onclick=()=>$('reset').click()
  new MutationObserver(()=>liteMenus()).observe($('stages'),{childList:true})
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]'))return
    if(c&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target.matches('input,textarea')){
      if(e.code==='KeyF'||(e.key==='Escape'&&document.body.classList.contains('immersive'))){immerse();return}
      if(e.code==='KeyR'){$('reset').click();return}
      if(e.code==='KeyH'){hints();return}
    }
    if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||!c||e.target===$('bone'))return
    if(e.key==='Escape'){if(demo){stopDemo();refresh()}else close();return}
    if(e.target.matches('input,select') || e.code==='Space'&&e.target.matches('button'))return
    if(e.code==='Space'){e.preventDefault();$('pause').click()}
    if(e.key==='0')$('fit').click()
    if(e.key==='+'||e.key==='=')zoomBy(1.2)
    if(e.key==='-')zoomBy(1/1.2)

  })
  return {enabled,frame,loaded,close}
})()

