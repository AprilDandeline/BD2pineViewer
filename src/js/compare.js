'use strict'
const $ = id => document.getElementById(id)
const panels = []
const api = window.comparison
const clamp = (v,a,b) => Math.min(b, Math.max(a,v))
const basename = file => file.split(/[\\/]/).pop()
const stem = file => basename(file).replace(/\.(json|skel)$/i,'').toLowerCase()
const linked = () => $('syncTime').checked
const grouped = () => $('syncView').checked
let active, started=false, last=0, draggingTime=false, warning=''
const letter = i => 'ABCDEF'[i]
function options(select, list, selected) {
  select.replaceChildren(...list.map(name=>new Option(name,name,false,name===selected)))
  select.disabled = !list.length
}
function selectPanel(p) {
  active=p
  panels.forEach(q=>q.el.classList.toggle('active',q===p))
  updateBar()
}
function targets(p=active) {return linked()?panels:[p]}
function viewTargets(p) {return grouped()?panels:[p]}
function duration() {return Math.max(0,...targets().map(p=>p.duration||0))}
function updateBar() {
  if (!active) return
  const t=active.clock, len=duration()
  $('target').textContent=linked()?tr('全部','All'):tr(letter(active.i)+' 栏','Panel '+letter(active.i))
  $('time').textContent=t.time.toFixed(2)+' / '+len.toFixed(2)+' s'
  if(!draggingTime) $('seek').value=len?Math.round(t.time/len*10000):0
  $('play').textContent=t.running?tr('暂停','Pause'):tr('播放','Play')
  $('speed').value=String(t.speed).replace(/^0\./,'.')
  const anim=active.anim.value
  const missing=panels.filter(q=>anim && q.model && !q.model.data.findAnimation(anim)).map(q=>letter(q.i))
  $('notice').textContent=(warning && warning()) || ($('syncAnim').checked && anim && missing.length
    ? tr(missing.join('、')+' 栏缺少同名动画，保留原动作','No matching animation in '+missing.join(', ')+'. Keeping current animation.')
    : letter(active.i)+' · '+(active.file?basename(active.file):tr('等待载入','Waiting for file'))+tr('   /   逐帧步长 1/30 秒','   /   Frame step 1/30 s'))
}
function changeTime(seconds, pause=false) {
  const t=clamp(seconds,0,duration())
  for(const p of targets()) {
    p.clock.time=t
    if(pause) p.clock.running=false
    p.dirty=true
  }
  updateBar()
}
function togglePlay() {
  const run=!active.clock.running
  if(run && active.clock.time>=duration()) changeTime(0)
  for(const p of targets()) p.clock.running=run
  updateBar()
}
function resetView(p) {
  for(const q of viewTargets(p)) {q.view={x:0,y:0,z:1};q.dirty=true}
}
function viewChange(p,values) {
  for (const q of viewTargets(p)) {q.view={...values};q.dirty=true}
}
function pose(p,seconds) {
  const {state,skel,entry}=p.model
  const t=Math.min(seconds,p.duration)
  const rewind=seconds<p.lastTime || p.lastTime<0 || Math.abs(seconds-p.lastTime)>.2
  if(rewind) skel.setToSetupPose()
  const dt=rewind?0:Math.max(0,t-Math.min(p.lastTime,p.duration))
  if(entry) {
    entry.trackTime=t
    state.apply(skel)
  }
  skel.update(dt)
  skel.updateWorldTransform(rewind?spine.Physics.reset:spine.Physics.update)
  p.lastTime=seconds
}
function bounds(p) {
  const {data,skel}=p.model
  let b=skel.getBoundsRect()
  if (![b.x,b.y,b.width,b.height].every(Number.isFinite) || b.width<=0 || b.height<=0)
    b=data.width>0 && data.height>0 ? data : {x:-500,y:-500,width:1000,height:1000}
  return {cx:b.x+b.width/2,cy:b.y+b.height/2,w:b.width,h:b.height}
}
function animatePanel(p,name) {
  if(!p.model) return
  const m=p.model
  const a=m.data.findAnimation(name)
  if(!a) return
  m.skel.setToSetupPose()
  m.state=new spine.AnimationState(new spine.AnimationStateData(m.data))
  m.entry=m.state.setAnimation(0,name,false)
  p.duration=a.duration
  p.anim.value=name
  p.el.querySelector('.duration').textContent=a.duration.toFixed(2)+' s'
  p.lastTime=-1
  pose(p,0)
  p.box=bounds(p)
  p.dirty=true
}
function changeAnimation(p) {
  warning=''
  const group=$('syncAnim').checked?panels:[p]
  for(const q of group) {
    if(p.anim.value && q.model?.data.findAnimation(p.anim.value)) {
      animatePanel(q,p.anim.value)
      q.clock.time=0
    }
  }
  changeTime(0)
  panels.forEach(q=>q.dirty=true)
}
function redraw(p) {
  const {ctx,renderer,canvas,view:v}=p
  const dpr=Math.min(1.5,window.devicePixelRatio||1)
  const w=Math.max(1,Math.round(canvas.clientWidth*dpr)),h=Math.max(1,Math.round(canvas.clientHeight*dpr))
  if(canvas.width!==w) canvas.width=w
  if(canvas.height!==h) canvas.height=h
  const gl=ctx.gl
  gl.viewport(0,0,w,h)
  gl.clearColor(0,0,0,0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  if(!p.model) return
  if(p.lastTime!==p.clock.time) pose(p,p.clock.time)
  const ref=panels[0]
  const b=grouped() && ref.box && stem(ref.file)===stem(p.file) ? ref.box : p.box
  const cam=renderer.camera
  cam.setViewport(w,h)
  cam.zoom=Math.max(b.w/w,b.h/h)*1.06/v.z
  cam.position.x=b.cx-v.x*w*cam.zoom
  cam.position.y=b.cy+v.y*h*cam.zoom
  cam.update()
  renderer.begin()
  renderer.drawSkeleton(p.model.skel,p.model.pma)
  renderer.end()
  if(p.prevZ!==v.z) {
    p.el.querySelector('.scale').textContent=Math.round(v.z*100)+'%'
    p.prevZ=v.z
  }
  p.dirty=false
}
function frame(now) {
  const dt=last?Math.min((now-last)/1000,.1):0
  last=now
  const common=linked()?duration():0
  for(const p of panels) {
    const clock=p.clock
    const len=linked()?common:p.duration
    if(started && clock.running && len>0 && !(draggingTime && (linked()||p===active))) {
      clock.time=(clock.time+dt*clock.speed)%len
      p.dirty=true
    }
    if(p.model && p.dirty && !p.failed) {
      try {redraw(p)} catch(err) {p.failed=true;display(p,()=>tr('绘制失败。\n','Rendering failed.\n')+uiError(err),true)}
    }
  }
  if(!frame.next || now>=frame.next) {updateBar();frame.next=now+80}
  requestAnimationFrame(frame)
}
function display(p,text,error=false) {
  p.message=text
  p.msg.textContent=text?text():""
  p.msg.classList.toggle('error',error)
}
async function texture(p,token,name) {
  const bytes=await api.image(token,name)
  const url=URL.createObjectURL(new Blob([bytes]))
  try {
    const img=new Image()
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{img.src=''; reject(new Error('贴图加载超时 '+name))},30000)
      img.onload=()=>{clearTimeout(timer);resolve()}
      img.onerror=()=>{clearTimeout(timer);reject(new Error('贴图解码失败 '+name))}
      img.src=url
    })
    return new spine.GLTexture(p.ctx,img)
  } finally { URL.revokeObjectURL(url) }
}
async function build(p,file,version) {
  const {token,text,data}=await api.load(p.i,file)
  const textures=[]
  try {
    const atlas=new spine.TextureAtlas(text.replace(/^\uFEFF/,''))
    for(const page of atlas.pages) {
      if(p.version!==version) throw new Error('已切换文件')
      const tex=await texture(p,token,page.name)
      textures.push(tex)
      page.setTexture(tex)
    }
    const find=atlas.findRegion.bind(atlas)
    atlas.findRegion=name=>find(name)||atlas.regions.find(r=>r.name.trim()===name.trim())
    const loader=new spine.AtlasAttachmentLoader(atlas)
    const parsed=/\.skel$/i.test(file)
      ?new spine.SkeletonBinary(loader).readSkeletonData(new Uint8Array(data))
      :new spine.SkeletonJson(loader).readSkeletonData(JSON.parse(new TextDecoder().decode(data)))
    const skel=new spine.Skeleton(parsed)
    const skin=parsed.skins.find(x=>x.name!=='default') || parsed.skins[0]
    if(skin) skel.setSkinByName(skin.name)
    skel.setToSetupPose()
    skel.updateWorldTransform(spine.Physics.reset)
    return {skel,data:parsed,textures,pma:!!atlas.pages[0]?.pma}
  } catch(err) {textures.forEach(t=>t.dispose());throw err}
  finally {api.release(token)}
}
function defaultAnim(data) {
  return (data.animations.find(a=>/^idle$/i.test(a.name)) ||
    data.animations.find(a=>/idle|wait|stand/i.test(a.name)) || data.animations[0])?.name || ''
}
async function load(p,item) {
  const version=++p.version
  display(p,()=>tr('正在加载…','Loading…'))
  warning=''
  const old=p.model
  const prev={model:old,file:p.file,box:p.box,duration:p.duration,lastTime:p.lastTime}
  let model
  try {
    if(!p.renderer) {
      p.ctx=new spine.ManagedWebGLRenderingContext(p.canvas,{alpha:true,antialias:false})
      if(!p.ctx.gl) throw new Error('WebGL 不可用')
      p.renderer=new spine.SceneRenderer(p.canvas,p.ctx)
    }
    model=await build(p,item.file,version)
    if(p.version!==version) {model.textures.forEach(t=>t.dispose());return}
    const preferred=($('syncAnim').checked && (active!==p ? active?.anim.value : panels.find(q=>q!==p && q.model)?.anim.value)) || p.anim.value
    const name=preferred && model.data.findAnimation(preferred)?preferred:defaultAnim(model.data)
    Object.assign(p,{model,file:item.file,duration:0,lastTime:-1,failed:false,dirty:true})
    p.box=bounds(p)
    if(name) animatePanel(p,name)
    else {pose(p,0);p.el.querySelector('.duration').textContent=tr('静态','Still')}
    options(p.anim,model.data.animations.map(a=>a.name),name)
    options(p.skin,model.data.skins.map(s=>s.name),model.skel.skin?.name)
    p.skin.hidden=model.data.skins.length<=1
    if (linked()) Object.assign(p.clock,panels[0].clock)
    else p.clock.time=0
    const label=item.label || item.file.split(/[\\/]/).slice(-2,-1)[0]
    p.title.textContent=label || basename(item.file)
    p.title.title=item.file
    old?.textures.forEach(t=>t.dispose())
    display(p,'')
    panels.forEach(q=>q.dirty=true)
  } catch(err) {
    if(p.version!==version) return
    if(model) model.textures.forEach(t=>t.dispose())
    Object.assign(p,prev)
    if(!old) p.title.textContent=item.label||basename(item.file)
    console.error(err)
    if(old) {
      warning=()=>letter(p.i)+tr(' 栏替换失败，已保留原文件。',': Replacement failed. Kept original. ')+uiError(err)
      display(p,'')
    } else display(p,()=>tr('载入失败，可点「替换」重试。\n','Load failed. Click Replace to retry.\n')+uiError(err),true)
  }
  updateBar()
}
function createPanel(i) {
  const el=$('panel').content.firstElementChild.cloneNode(true)
  const one=sel=>el.querySelector(sel)
  const p={el,i,canvas:one('canvas'),title:one('.name'),msg:one('.message'),anim:one('.animation'),skin:one('.skin'),
    version:0,duration:0,view:{x:0,y:0,z:1},clock:{running:true,speed:1,time:0}}
  panels.push(p)
  $('grid').append(el)
  one('b').textContent=letter(i)
  el.onpointerdown=()=>selectPanel(p)
  el.onfocusin=()=>selectPanel(p)
  one('.replace').onclick=async()=>{
    const file=await api.choose()
    if(file) await load(p,{file})
  }
  el.ondragover=e=>{e.preventDefault();el.classList.add('drop')}
  el.ondragleave=()=>el.classList.remove('drop')
  el.ondrop=e=>{
    e.preventDefault()
    el.classList.remove('drop')
    const file=Array.from(e.dataTransfer.files).find(f=>/\.(skel|json)$/i.test(f.name))
    if(file) load(p,{file:file.path})
    else {warning=()=>tr('请拖入 .skel 或 .json 骨架文件','Drop a .skel or .json skeleton file.');updateBar()}
  }
  p.anim.onchange=()=>changeAnimation(p)
  p.skin.onchange=()=>{
    p.model.skel.setSkinByName(p.skin.value)
    p.lastTime=-1;p.dirty=true
  }
  const c=p.canvas
  c.onpointerdown=e=>{
    if(e.button!==0)return
    c.setPointerCapture(e.pointerId)
    p.drag={x:e.clientX,y:e.clientY,view:p.view}
  }
  c.onpointermove=e=>{
    if(!p.drag)return
    const {x,y,view}=p.drag
    viewChange(p,{...view,x:view.x+(e.clientX-x)/c.clientWidth,y:view.y+(e.clientY-y)/c.clientHeight})
  }
  c.onlostpointercapture=()=>p.drag=null
  c.ondblclick=()=>resetView(p)
  c.onwheel=e=>{
    e.preventDefault()
    const v=p.view,z=clamp(v.z*Math.exp(-e.deltaY*.0014),.06,20)
    const x=e.offsetX/c.clientWidth-.5,y=e.offsetY/c.clientHeight-.5
    viewChange(p,{z,x:x-(x-v.x)*z/v.z,y:y-(y-v.y)*z/v.z})
  }
  new ResizeObserver(()=>p.dirty=true).observe(c)
  return p
}
$('syncTime').onchange=()=>{
  if(linked()) panels.forEach(p=>{Object.assign(p.clock,active.clock);p.dirty=true})
  updateBar()
}
$('syncAnim').onchange=()=>{if($('syncAnim').checked)changeAnimation(active);else updateBar()}
$('syncView').onchange=()=>{
  if(grouped())viewChange(active,active.view)
  panels.forEach(p=>p.dirty=true)
}
$('bg').oninput=e=>document.documentElement.style.setProperty('--back',e.target.value)
$('reset').onclick=()=>resetView(active)
$('restart').onclick=()=>changeTime(0)
$('play').onclick=togglePlay
$('back').onclick=()=>changeTime(active.clock.time-1/30,true)
$('next').onclick=()=>changeTime(active.clock.time+1/30,true)
$('speed').onchange=e=>targets().forEach(p=>p.clock.speed=Number(e.target.value))
$('seek').onpointerdown=()=>draggingTime=true
window.addEventListener('pointerup',()=>draggingTime=false)
window.addEventListener('pointercancel',()=>draggingTime=false)
$('seek').oninput=e=>changeTime(+e.target.value*duration()/10000,true)
document.addEventListener('keydown',e=>{
  if(!active || e.ctrlKey || e.altKey || e.metaKey)return
  if(e.target.tagName==='SELECT' && e.code!=='Space')return
  const action={Space:'play',ArrowLeft:'back',ArrowRight:'next',Home:'restart'}[e.code]
  if(action) {e.preventDefault();$(action).click()}
})
async function start() {
  const items=await api.init()
  const n=items.length
  $('count').textContent=n+tr(' 栏',' panels')
  const cols=n===2||n===4?2:3
  $('grid').style.gridTemplateColumns='repeat('+cols+',minmax(0,1fr))'
  $('grid').style.gridTemplateRows='repeat('+Math.ceil(n/cols)+',minmax(0,1fr))'
  items.forEach((_,i)=>createPanel(i))
  selectPanel(panels[0])
  translatePage()
  api.onReplace(item=>load(panels[1],item))
  requestAnimationFrame(frame)
  await Promise.all(items.map((item,i)=>load(panels[i],item)))
  const first=panels.find(p=>p.model)
  if(first) {
    selectPanel(first)
    const common=first.model.data.animations.find(a=>a.name===first.anim.value && panels.every(p=>!p.model||p.model.data.findAnimation(a.name))) ||
      first.model.data.animations.find(a=>panels.every(p=>!p.model||p.model.data.findAnimation(a.name)))
    if(common)first.anim.value=common.name
    changeAnimation(first)
  }
  started=true
}
document.addEventListener('ui-language',()=>{
  $('count').textContent=panels.length+tr(' 栏',' panels')
  for(const p of panels){
    if(p.message)p.msg.textContent=p.message()
    if(p.model&&!p.model.data.animations.length)p.el.querySelector('.duration').textContent=tr('静态','Still')
  }
  updateBar()
})
start().catch(e=>{$('notice').textContent=tr('对比窗口初始化失败。','Comparison failed to start.');console.error(e)})
