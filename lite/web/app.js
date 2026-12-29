import icons from './icons.js'
import {message} from './messages.js'
const $=id=>document.getElementById(id), html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
let lang='zh'
const L=(zh,en)=>lang==='en'?en:zh
const statusText=s=>lang==='en'?message(s):s
const tagName=t=>L(t,({'原版':'Original','推荐':'Recommended','待合并':'To merge','优质贴图':'Good textures','优质动画':'Good animation','存在问题':'Needs work','已修复':'Fixed','自制版本':'My version'})[t]||t)
const elementName=x=>L(x,({'火':'Fire','水':'Water','光':'Light','暗':'Dark','风':'Wind'})[x]||x)
const languageBus=new BroadcastChannel('bd2-lang')
function applyLanguage(code,redraw=true){
 lang=code==='en'?'en':'zh'
 prefs.lang=lang;terms()
 document.documentElement.lang=L('zh-CN','en')
 document.title=L('BD2pineViewer · 服装与模组','BD2pineViewer · Costumes and mods')
 $('language').value=lang
 $('sort').title=L('排序','Sort')
 $('query').placeholder=L('搜索角色、服装、资源编号、作者或备注','Search character, costume, ID, creator or notes')
 ;[...$('sort').options].forEach((el,i)=>{el.textContent=L(['最近修改','版本数量','名称排序','最近浏览'],['Last modified','Version count','Name','Recently viewed'])[i]})
 if(redraw&&prefs.stars){build();draw();meter()}
}
languageBus.onmessage=e=>{if(['en','zh'].includes(e.data))applyLanguage(e.data)}
$('language').onchange=async e=>{
 const v=e.target.value
 try{await api('set',{key:'lang',value:v});applyLanguage(v);languageBus.postMessage(v)}
 catch(err){$('language').value=lang;notify(err.message)}
}
const icon=(key,w=17)=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.75">${icons[key]||icons.Box}</svg>`
const btn=(key,img,text='',cls='',title=text)=>`<button title="${html(title)}" aria-label="${html(title)}" data-do="${html(key)}" class="${cls} ${text?'':'icon'}">${img?icon(img):''}${html(text)}</button>`
const size=n=>n>=2**30?(n/2**30).toFixed(2)+' GiB':(n/2**20).toFixed(1)+' MiB'
const escUrl=s=>s.split('/').map(encodeURIComponent).join('/')
let TYPES,NAV,MATCH
function terms(){
TYPES={all:[L("全部","All"),'Layers'],character:[L("角色","Character"),'UserRound'],skill:[L("技能","Skill"),'Clapperboard'],dating:[L("约会","Dating"),'Heart'],npc:['NPC','UsersRound'],art:[L("插画","Illustration"),'Images'],other:[L("其他","Other"),'Box']}
NAV={gallery:[L("角色图鉴","Gallery"),'LayoutGrid'],mods:[L("全部 Mod","All Mods"),'LibraryBig'],fav:[L("我的收藏","Favorites"),'Star'],recent:[L("最近浏览","Recent"),'RotateCcw'],check:[L("资源查重","Duplicates"),'Fingerprint'],issues:[L("资源检查","File checks"),'FileSearch'],inbox:[L("收件库","Inbox"),'Archive'],compare:[L("分屏对比","Compare"),'Columns2']}
MATCH={exact:L("完全相同","Identical"),assets:L("核心资源相同","Same assets"),partial:L("部分模型相同","Shared models"),skeleton:L("同骨架","Same skeletons"),texture:L("同贴图","Same textures"),conflict:L("启用冲突","Active conflict")}
}
const tone={'光':'#806344','暗':'#554274','风':'#275852','水':'#314e73','火':'#713e43'}
let rows=[],byId=new Map(),collection={},data={},prefs={},state={},rev=-1,tab='gallery',cat='all',mode='grid',costume='',marked=[],filter={},which='',count=0,current=[],groups=[],inbox=[],logoTimer,sort='count',engine=false
const active=x=>x.markers.some(m=>m.on)
const status=x=>!x.markers.length?'unmarked':!active(x)?'off':x.markers.every(m=>m.on)?'on':'partial'
const star=k=>btn('star:'+k,'Star','','bare star '+(prefs.stars[k]?'on':''),prefs.stars[k]?L("取消收藏","Remove from favorites"):L("收藏","Favorite"))
const starred=x=>prefs.stars[x.id]||prefs.stars['c'+x.key]
const covered=new Set(),heads=new Set()
const head=x=>heads.has(data.headAlias[x.cid]||x.cid)?`<span class="head"><img alt="" loading="lazy" src="heads/${data.headAlias[x.cid]||x.cid}.webp"></span>`:'<span class="head ghost"></span>'
function notify(s){$('toast').hidden=false;$('toast').textContent=s;clearTimeout(logoTimer);logoTimer=setTimeout(()=>$('toast').hidden=true,3600)}
async function api(name,b={}){
 const r=await fetch('api/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)})
 const x=await r.json();if(!r.ok)throw Error(statusText(x.error)||L("服务不可用","Service unavailable"));return x
}
function save(key,id,value){
 if(id)prefs[key][id]=value;else prefs[key]=value
 return api('set',{key,id,value})
}
function popup(title,body){
 const sheet=$('sheet')
 sheet.innerHTML=`<div class="modalhead"><h2>${html(title)}</h2>${btn('close','X','','bare',L("关闭","Close"))}</div>`+body
 if(!sheet.open)sheet.showModal()
}
function close(){$('sheet').close()}
function empty(text,act='reset',label=L("清除筛选","Clear filters")){
 return `<div class="empty">${icon('ScanSearch',38)}<h3>${html(text)}</h3>${act?btn(act,'',label):''}</div>`
}
function prep(x){
 let d=data.db[x.cid], fallback=x.label[0]||x.name.replace(/[-_ ]?V\d+.*/i,'')
 x.key=x.cid||'u'+x.id
 x.role=(lang==='en'&&d?.[2])||d?.[0]||(lang==='zh'&&x.label[2])||fallback
 x.cost=(lang==='en'&&(d?.[3]||x.label[1]))||d?.[1]||(lang==='zh'&&x.label[3])||x.label[1]||TYPES[x.category][0]
 x.elem=d?.[4]||''
 x.text=norm([x.name,x.cid,x.names,x.author,...x.label,...(d||[]),TYPES[x.category][0],x.category].join(' '))
 return x
}
function norm(s){return s.toLowerCase().replace(/[\s_-]/g,'')}
function build(){
 byId=new Map([...rows,...inbox].map(x=>[x.id,prep(x)]))
 collection={}
 for(const x of rows)(collection[x.key]??=[]).push(x)
 marked=marked.filter(k=>byId.has(k))
}
function source(){
 const choose={fav:starred,recent:x=>prefs.recent[x.id],issues:x=>x.issues.length||(!x.models.length&&!x.images.length),compare:x=>marked.includes(x.id)}
 return tab==='inbox'?inbox:tab==='compare'?marked.map(id=>byId.get(id)).filter(Boolean):tab==='check'?rows.filter(x=>x.matches.length||x.conflicts.length):choose[tab]?rows.filter(choose[tab]):rows
}
const filterCount=()=>Object.values(filter).filter(Boolean).length
function controls(){
 const nums=[Object.keys(collection).length,rows.length,rows.filter(starred).length,rows.filter(x=>prefs.recent[x.id]).length,count,rows.filter(x=>x.issues.length||(!x.models.length&&!x.images.length)).length,inbox.length,marked.length]
 $('nav').innerHTML=Object.entries(NAV).map(([k,[name,img]],i)=>`${i===0?'<small>'+L('模组库','Library')+'</small>':i===4?'<small>'+L('工具','Tools')+'</small>':''}<button class="${tab===k?'active':''}" data-do="tab:${k}" title="${name}">${icon(img,18)}<span>${name}</span><b>${nums[i].toLocaleString()}</b></button>`).join('')
 $('settings').innerHTML=icon('Settings',18)
 $('settings').title=$('settings').ariaLabel=L('资料库设置','Library settings')
 $('filters').innerHTML=icon('SlidersHorizontal')+L("筛选","Filters")+(filterCount()?' · '+filterCount():'')
 $('filters').classList.toggle('active',!!filterCount())
 $('mode').innerHTML=btn('mode:grid','LayoutGrid','',mode==='grid'?'active':'bare',L("服装卡片","Costume cards"))+btn('mode:list','List','',mode==='list'?'active':'bare',L("按文件夹列出","Folders"))+btn('mode:group','UsersRound','',mode==='group'?'active':'bare',L("按角色分组","Group by character"))
 $('mode').hidden=tab==='check';$('mode').style.display=tab==='check'?'none':''
 $('sort').value=sort
 const multi=marked.length>=2
 const start=multi?L('开始分屏','Start comparison')+' ('+marked.length+')':L('再选 1 项','Select one more')
 const normal=tab==='check'?btn('verify','ScanLine',L('完整校验','Full scan'),'primary'):btn('intake','FolderPlus',L('预览新包','Preview package'),'primary')
 $('tools').classList.toggle('picking',!!marked.length)
 $('tools').innerHTML=btn('refresh','RefreshCw','','bare optional',L('刷新目录 · F5','Refresh · F5'))+
    (marked.length?multi?btn('launch','Columns2',start,'primary split'):`<span class="awaiting">${icon('Columns2',16)}${start}</span>`:normal)
 $('tray').innerHTML=marked.length?`<span class="truncate" title="${html(marked.map(k=>byId.get(k).name).join('\n'))}">${L("已选 ","Selected ")}${marked.length} / 6　${html(marked.map((k,i)=>String.fromCharCode(i+65)+' · '+byId.get(k).name).join('　'))}</span>`+
    btn('unmark','',L('清空','Clear'),'bare')+
    (multi?btn('splitNow','Columns2',L('开始分屏','Start comparison'),'primary'):localStorage.getItem('latest-compare')?btn('replaceB','Columns2',L('替换 B','Replace B')):''):''
}
function type(k){return `<span class="type ${k}">${icon(TYPES[k][1],14)}${TYPES[k][0]}</span>`}
function tile(list){
 const x=list[0],key=x.key,types=[...new Set(list.map(v=>v.category))]
 const picked=prefs.kv['cover:'+key],mini=!picked&&!covered.has(x.cid)&&heads.has(x.cid)
 const src=picked||(covered.has(x.cid)?'portraits/'+x.cid+'.webp':mini?'heads/'+x.cid+'.webp':'')
 return `<article class="card" data-do="versions:${key}" tabindex="0" role="button" aria-label="${html(x.role+' '+x.cost)}">
 <div class="portrait${mini?' mini':''}" style="--glow:${tone[x.elem]||'#3a465d'}"><span class="placeholder" ${src?'hidden':''}>${html(x.role.match(/[\u3400-\u9fff]/)?.[0]||x.role.slice(0,1))}</span>${src?`<img alt="" loading="lazy" src="${html(src)}">`:''}</div>
 <span class="badge" aria-label="${list.length}${L(' 个版本',list.length===1?' version':' versions')}" title="${list.length}${L(' 个版本',list.length===1?' version':' versions')}">${icon('Layers',12)}${list.length}</span>${star('c'+key)}
 <div class="caption"><h3 title="${html(x.role)}">${html(x.role)}</h3><p title="${html(x.cost)}">${html(x.cost)}</p><div class="types">${types.sort((a,b)=>Object.keys(TYPES).indexOf(a)-Object.keys(TYPES).indexOf(b)).map(k=>`<span class="type ${k}" title="${TYPES[k][0]}" aria-label="${TYPES[k][0]}">${icon(TYPES[k][1],14)}<span>${TYPES[k][0]}</span></span>`).join('')}</div></div></article>`
}
function row(x){
 const id=x.id,i=marked.indexOf(id),s=status(x),name=html(x.name)
 return `<div class="row ${i>=0?'selected':''}">
 ${x.models.length?btn('pick:'+id,i<0?'Plus':null,i<0?'':String.fromCharCode(65+i),i<0?'box bare':'box active',i<0?L('加入分屏','Select for comparison'):L('取消选择','Deselect')):'<span class="box"></span>'}
 ${head(x)}${type(x.category)}
 <div role="button" tabindex="0" data-do="view:${id}" class="title" title="${L('点击预览','Click to preview')} · ${name}">${name}${x.models.length>1?'<small>'+x.models.length+L(' 个骨架',' skeletons')+'</small>':''}</div>
 ${x.issues.length||x.conflicts.length?btn('more:'+id,'TriangleAlert','','bare warn',L("查看提示","Show warnings")):''}
 <div class="who truncate" title="${html(x.role+' · '+x.cost)}">${html(x.role+' · '+x.cost)}</div>
 ${star(id)}${inbox.includes(x)?'':btn('rename:'+id,'PencilLine',L('重命名','Rename'),'rename')}
 ${inbox.includes(x)?`<span class="flag">${L("候选","Candidate")}</span>`:s==='unmarked'?`<span class="flag">${L("无标记","No marker")}</span>`:btn('toggle:'+id,'',{on:L("已启用","Enabled"),partial:L("部分启用","Partial"),off:L("已禁用","Disabled")}[s],'flag '+s,L("更改状态","Change status"))}
 ${btn('more:'+id,'Ellipsis','','bare',L("详情、备注与管理","Details, notes and actions"))}</div>`
}
function pairs(list){
 const seen=new Set(),out=[]
 for(const x of list){
  const ms=[...x.matches,...x.conflicts.flatMap(s=>rows.filter(v=>v.id!==x.id&&v.conflicts.includes(s)).map(v=>({id:v.id,kind:'conflict'})))]
  for(const m of ms){
   const v=byId.get(m.id),key=[x.id,m.id].sort().join('-')+m.kind
   if(!v||seen.has(key))continue
   seen.add(key);out.push([x,v,m.kind])
  }
 }
 return out
}
function order(a,b){
 return sort==='time'?b.mtime-a.mtime:sort==='recent'?(prefs.recent[b.id]||0)-(prefs.recent[a.id]||0):a.name.localeCompare(b.name,lang==='en'?'en':'zh-Hans-CN',{numeric:true})
}
function draw(reset=false){
 if(!prefs.stars)return
 const words=$('query').value.trim().split(/\s+/).map(norm).filter(Boolean)
 let list=source().filter(x=>{
   if(filter.state&&status(x)!==filter.state)return false
   if(filter.tag&&!(prefs.tags[x.id]||[]).includes(filter.tag)||filter.elem&&x.elem!==filter.elem)return false
   if(filter.only==='multi'&&x.models.length<2||filter.only==='note'&&!prefs.notes[x.id]||filter.only==='fav'&&!starred(x)||filter.only==='issue'&&!x.issues.length)return false
   const hay=x.text+norm((prefs.notes[x.id]||'')+' '+(prefs.tags[x.id]||[]).flatMap(t=>[t,tagName(t)]).join(' '))
   return words.every(w=>hay.includes(w))
 })
 let body='',extra='',unit=L("个文件夹","folders")
 if(costume){
  const v=byId.get(costume)
  if(v){
    const choices=Object.values(collection).filter(z=>z[0].role===v.role)
    extra=`<div class="hgroup">${btn('back','ArrowLeft',L("图鉴","Gallery"),'bare')}${head(v)}<strong>${html(v.role)}</strong>${choices.map(z=>btn('switch:'+z[0].id,'',z[0].cost+'  '+z.length,z[0].key===v.key?'active':'')).join('')}${btn('cover:'+v.key,'Image','','bare',L("设置封面","Set cover"))}</div>`
    list=list.filter(x=>x.key===v.key)
  }
 }
 const tally={all:list.length}
 for(const x of list)tally[x.category]=(tally[x.category]||0)+1
 $('cats').innerHTML=Object.entries(TYPES).map(([k,[s,img]])=>`<button class="${cat===k?'active':''}" data-do="cat:${k}">${icon(img,15)}${s}<b>${(tally[k]||0).toLocaleString()}</b></button>`).join('')
 if(cat!=='all')list=list.filter(x=>cat===x.category)
 if(tab!=='compare')list.sort(order)
 current=list
 let n=list.length
 count=pairs(rows.filter(v=>v.matches.length||v.conflicts.length)).length
 if(tab==='check'){
   const all=pairs(list),matches=all.filter(z=>!which||z[2]===which)
   extra=`<div class="hgroup">${[['',L("所有关系","All matches")],...Object.entries(MATCH)].map(([k,v])=>btn('match:'+k,'',v+'  '+(k?all.filter(z=>z[2]===k).length:all.length),which===k?'active':'bare')).join('')}${btn('report','Download','','bare',L("导出匹配清单","Export matches"))}</div>`
   n=matches.length;unit=L("组匹配","matches")
   body=matches.map(([x,y,k])=>`<div class="match"><div><strong>${MATCH[k]}</strong>${html(x.name)}<br>${html(y.name)}</div>${btn('more:'+x.id,'','A','bare',L("查看左侧文件夹","View left entry"))}${btn('more:'+y.id,'','B','bare',L("查看右侧文件夹","View right entry"))}${btn('versus:'+x.id+':'+y.id,'Columns2',L("对比","Compare"))}</div>`).join('')
 }else if(mode==='grid'){
   const map=new Map()
   for(const x of list){if(!map.has(x.key))map.set(x.key,[]);map.get(x.key).push(x)}
   groups=[...map.values()]
   if(sort==='count')groups.sort((a,b)=>b.length-a.length||order(a[0],b[0]))
   n=groups.length;unit=L("张卡片","cards")
   body=n?'<div class="grid">'+groups.map(tile).join('')+'</div>':''
 }else if(mode==='group'){
   const map=new Map(),loose=[]
   for(const x of list){
    if(prefs.whitelist?.includes(x.name)){loose.push(x);continue}
    if(!map.has(x.role))map.set(x.role,[]);map.get(x.role).push(x)
   }
   extra+=`<div class="hgroup">${btn('openAll','',L("展开全部","Expand all"),'bare')}${btn('foldAll','',L("折叠全部","Collapse all"),'bare')}</div>`
   body=[...map].map(([k,a])=>`<details open><summary>${html(k)}　${a.length}</summary>${a.sort((p,q)=>p.cost.localeCompare(q.cost)||order(p,q)).map(row).join('')}</details>`).join('')+loose.map(row).join('')
 }else body=list.map(row).join('')
 $('headline').innerHTML=`<h1>${costume?L("服装版本","Versions"):NAV[tab][0]}</h1><span>${n.toLocaleString()} ${lang==='en'&&n===1?(unit==='matches'?'match':unit.slice(0,-1)):unit}</span>`
 $('custom').innerHTML=extra
 $('results').innerHTML=body||(!prefs.root?empty(L("选择你的 Mod 根目录","Choose your Mods folder"),'root',L("选择目录","Choose folder")):!rows.length&&state.busy?empty(L("正在整理 Mod 目录…","Scanning folders…"),''):tab==='inbox'&&!inbox.length?empty(L("选择 ZIP 或候选文件夹，可先查重再分屏。","Check a ZIP or folder for duplicates and preview it side by side."),'intake',L("选择新包","Choose package")):tab==='check'&&!count?empty(state.busy?L("正在比对资源…","Comparing assets…"):L("没有重复资源或标记冲突","No duplicate files or conflicts"),''):tab==='compare'&&!marked.length?empty(L("在列表点 ＋，按顺序加入对比。","Select mods with + in the order you want to compare them."),'tab:mods',L("浏览 Mod","Browse mods")):empty(L("没有符合条件的项目","No results")))
 if(reset)$('viewport').scrollTop=0
 controls()
}
$('results').addEventListener('error',e=>{if(e.target.tagName==='IMG'){e.target.hidden=true;if(e.target.previousElementSibling)e.target.previousElementSibling.hidden=false}},true)
function reset(){cat='all';costume='';$('query').value='';filter={};which=''}
function nav(t){tab=t;reset();mode=t==='gallery'?'grid':'list';sort=t==='gallery'?'count':t==='recent'?'recent':prefs.sort||'time';draw(true)}
function choices(list,selected){return list.map(([k,s])=>`<option value="${html(k)}" ${selected===k?'selected':''}>${html(s)}</option>`).join('')}
function searchOptions(){
 const fields=[['state',L("启用状态","Status"),[['on',L("已启用","Enabled")],['partial',L("部分启用","Partial")],['off',L("已禁用","Disabled")],['unmarked',L("无标记","No marker")]]],['only',L("条件","Show only"),[['multi',L("多骨架","Multiple skeletons")],['note',L("有备注","With notes")],['fav',L("已收藏","Favorites")],['issue',L("图集或贴图缺失","Missing atlas or texture")]]],['elem',L("属性","Element"),[...Object.keys(tone)].map(x=>[x,elementName(x)])],['tag',L("标签","Tags"),[...new Set(Object.values(prefs.tags).flat())].map(t=>[t,tagName(t)])]]
 popup(L("筛选 Mod","Filter mods"),fields.map(([k,s,a])=>`<label class="field">${s}<select id="fl-${k}">${choices([['',L("不限","Any")],...a],filter[k])}</select></label>`).join('')+`<div class="actions">${btn('reset','',L("重置","Reset"),'bare')}${btn('apply','Check',L("应用筛选","Apply"),'primary')}</div>`)
}
function details(x){
 let id=x.id,tag=prefs.tags[id]||[],temp=inbox.includes(x),notes=prefs.notes[id]||''
 popup(x.name,`<p class="entryinfo">${head(x)}${html([x.role,x.cost,x.cid,x.author,size(x.size)].filter(Boolean).join(' · '))}</p>
 ${x.label[0]?`<p>CSV · ${html(x.label.slice(0,2).filter(Boolean).join(' / '))}</p>`:''}
 <div class="choices">${btn('view:'+id,'Play',L("预览","Preview"),'primary')}${temp?'':btn('open:'+id,'FolderOpen',L("打开目录","Open folder"))+(x.markers.length?btn('markers:'+id,'ListChecks',L("标记 ","Markers · ")+x.markers.length):'')+btn('except:'+id,'Layers',prefs.whitelist?.includes(x.name)?L("参与分组","Group this folder"):L("分组例外","Exclude from groups"))}</div>
 ${[...x.conflicts.map(k=>L("启用冲突 · ","Active conflict ·")+k),...x.issues].map(s=>'<p class="warn">'+html(statusText(s))+'</p>').join('')}
 ${temp?'':`<label class="field">${L("私人备注","Private notes")}<textarea id="memo" maxlength="4000" placeholder="${L("仅在此处显示。可用搜索框查找。","Only visible here. Searchable in your library.")}">${html(notes)}</textarea></label>
 <label class="field">${L("标签","Tags")}<input id="tags" maxlength="250" placeholder="${L("用逗号分隔","Separate with commas")}" value="${html(tag.map(tagName).join(L('，',', ')))}"></label>
 <div class="choices">${['原版','推荐','待合并','优质贴图','优质动画','存在问题','已修复','自制版本'].map(t=>btn('tag:'+t,'',tagName(t),tag.includes(t)?'active':'')).join('')}</div>
 <div class="actions">${btn('close','',L("取消","Cancel"),'bare')}${btn('save:'+id,'Check',L("保存","Save"),'primary')}</div>`}
 ${x.matches.map(m=>byId.has(m.id)?`<div class="match"><div><strong>${MATCH[m.kind]}</strong>${html(byId.get(m.id).name)}</div>${btn('versus:'+m.id+':'+id,'Columns2',L("分屏","Compare"))}</div>`:'').join('')}
 <details><summary>${L("资源信息 · ","Resources · ")}${x.models.length}${L(" 个骨架"," skeletons")}</summary><p>${x.models.map(html).join('<br>')}</p><p style="font-family:monospace">${html(x.digest||L("等待校验","Waiting for scan"))}</p></details>`)
}
function tabs(x,model){
 return {file:'media/'+x.id+'/'+escUrl(model),label:x.name,audio:x.audio.map(a=>({path:a,url:'media/'+x.id+'/'+escUrl(a)}))}
}
function view(ids,replace=false,chosen=[]){
 const bundle=ids.map(id=>byId.get(id))
 if(bundle.length>6||bundle.some(m=>!m))throw Error(L("找不到版本，请刷新目录","Version not found. Refresh the library."))
 for(let i=0;i<bundle.length;i++){
  const x=bundle[i]
  if(!x.models.length){
   if(bundle.length!==1||!x.images.length)throw Error(L("找不到完整的骨架、图集和贴图，请在详情中查看提示。","Incomplete skeleton, atlas or texture. See Details."))
   if(!inbox.includes(x)){save('recent',x.id,Date.now());controls()}popup(x.name,x.images.map(s=>`<img loading="lazy" style="width:100%" src="media/${x.id}/${escUrl(s)}">`).join(''));return
  }
  if(!chosen[i]&&x.models.length>1){
    let idx=[...x.models.keys()]
    if(i>0)idx.sort((a,b)=>Number(x.models[b].split('/').pop()===chosen[0].split('/').pop())-Number(x.models[a].split('/').pop()===chosen[0].split('/').pop()))
    popup(L("选择骨架 · ","Choose skeleton · ")+x.name,idx.map(n=>btn('bone:'+n,'Layers',x.models[n],'entry')).join(''))
    $('sheet').querySelectorAll('.entry').forEach(b=>b.onclick=()=>{chosen[i]=x.models[+b.dataset.do.split(':')[1]];view(ids,replace,chosen)})
    return
  }
  chosen[i]??=x.models[0]
 }
 close()
 const items=bundle.map((x,i)=>tabs(x,chosen[i]))
 for(const x of bundle)if(!inbox.includes(x))save('recent',x.id,Date.now())
 if(replace){
  const ch=new BroadcastChannel('bd2-replace');let ok=false
  ch.onmessage=()=>{ok=true;ch.close();notify(L("已替换 B 栏","Panel B replaced"))}
  ch.postMessage({item:items[0],target:localStorage.getItem('latest-compare')})
  setTimeout(()=>{ch.close();if(!ok)notify(L("请先打开一个分屏窗口，或再勾选一项开始对比","Open a comparison or select another mod first."))},650);return
 }
 const id=crypto.randomUUID()
 localStorage.setItem('open:'+id,JSON.stringify(items))
 if(items.length>1)localStorage.setItem('latest-compare',id)
 controls()
 const u='viewer/'+(items.length>1?'compare':'index')+'.html?view='+id
 const handle=window.open(u,'_blank',`popup,width=${Math.max(420,Math.min(1360,screen.availWidth-36))},height=${Math.max(310,Math.min(840,screen.availHeight-76))},resizable=yes`)
 if(!handle)popup(L("允许打开预览窗口","Allow preview windows"),`<a href="${u}" target="_blank">${L("在新标签页打开预览","Open preview in a new tab")}</a>`)
}
function getTags(){
 const builtin=[...document.querySelectorAll('#sheet [data-do^="tag:"]')].map(b=>b.dataset.do.slice(4))
 return [...new Set($('tags').value.split(/[,，、]/).map(t=>t.trim()).filter(Boolean).map(t=>builtin.find(k=>tagName(k)===t)||t))].slice(0,20)
}

async function act(key){
 const [k,id,extra]=key.split(':'), x=byId.get(id)
 switch(k){
 case 'tab':nav(id);return
 case 'cat':cat=id;draw(true);return
 case 'mode':mode=id;if(id==='grid')costume='';draw(true);return
 case 'star':await save('stars',id,!prefs.stars[id]);break
 case 'pick':
   if(marked.includes(id))marked=marked.filter(k=>k!==id)
   else if(marked.length<6)marked.push(id)
   else throw Error(L("最多同时选择六项","Select up to six mods."))
   break
 case 'versions':{const g=groups.find(g=>g[0].key===id);costume=g[0].id;mode='list';draw(true);return}
 case 'back':costume='';mode='grid';draw(true);return
 case 'switch':costume=id;cat='all';$('query').value='';filter={};draw(true);return
 case 'cover':{
  popup(L("服装封面","Costume cover"),`<p>${L("可以选取本地图片，也可以从 ","Choose an image on your PC or use the ")}<a href="https://browndust2-wiki.souseha.com/tw/get-image" target="_blank" rel="noopener noreferrer">${L("BD2DB 角色图像下载器","BD2DB image downloader")}</a>${L(" 下载后选择。仅更改图鉴封面。",". Only the gallery cover will change.")}</p><div class="actions">${btn('defaultpic:'+id,'RotateCcw',L("恢复默认","Reset cover"))}${btn('choosepic:'+id,'Image',L("选择图片","Choose image"),'primary')}</div>`);return}
 case 'choosepic':case 'defaultpic':{
   const url=k==='choosepic'?await api('select',{kind:'picture'}):''
   if(url!==null){await save('kv','cover:'+id,url);close()}break}
 case 'reset':close();reset();draw(true);return
 case 'filters':searchOptions();return
 case 'apply':filter=Object.fromEntries(['state','only','elem','tag'].map(t=>[t,$('fl-'+t).value]));close();draw(true);return
 case 'close':close();return
 case 'more':details(x);return
 case 'open':await api('folder',{id});return
 case 'rename':
   popup(L("重命名文件夹","Rename folder"),`<p class="entryinfo">${head(x)}${html([x.role,x.cost,...x.label.slice(0,2)].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · '))}</p><input id="newname"  value="${html(x.name)}"><div class="actions">${btn('close','',L("取消","Cancel"),'bare')}${btn('renameOK:'+id,'Check',L("确认改名","Rename"),'primary')}</div>`)
   $('newname').focus();$('newname').select();$('newname').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('sheet').querySelector('[data-do^="renameOK:"]').click()}};return
 case 'except':await api('except',{id});prefs=await api('prefs');close();break
 case 'toggle':case 'markers':{
   const toggle=k==='toggle',on=status(x)!=='on'
   popup(toggle?(on?L("启用","Enable"):L("禁用","Disable"))+' Mod':L("单独管理标记","Manage markers"),`<p>${html(x.name)}</p><p>${L("保存将更改此文件夹中的实际标记。勾选表示启用。","Saving changes the marker files in this folder. Checked means enabled.")}</p><div class="choices">${btn('checks:yes','',L("全选","Select all"))}${btn('checks:no','',L("全部取消","Clear all"))}</div>
    ${x.markers.map((m,i)=>`<label class="pair"><span>${html(m.path)}</span><input type="checkbox" data-mark="${i}" ${(toggle?on:m.on)?'checked':''}></label>`).join('')}<div class="actions">${btn('close','',L("取消","Cancel"),'bare')}${btn('saveMarks:'+id,'Check',L("保存状态","Save status"),'primary')}</div>`);return}
 case 'checks':document.querySelectorAll('[data-mark]').forEach(c=>c.checked=id==='yes');return
 case 'renameOK':case 'saveMarks':{
    if(k==='renameOK')await api('rename',{id,name:$('newname').value})
    else await api('toggle',{id,states:Object.fromEntries([...document.querySelectorAll('[data-mark]')].map(e=>[x.markers[e.dataset.mark].path,e.checked]))})
    close();notify(L("已保存，正在刷新目录","Saved. Refreshing folders…"));return}
 case 'save':{
   await save('notes',id,$('memo').value.trim());await save('tags',id,getTags());close();notify(L("备注与标签已保存","Notes and tags saved"));break}
 case 'tag':{
    const a=getTags(),on=a.includes(id);$('tags').value=(on?a.filter(t=>t!==id):a.concat(id)).map(tagName).join(L('，',', '));document.querySelector('[data-do="tag:'+id+'"]').classList.toggle('active',!on);return}
 case 'replaceB':if(marked.length===1)view(marked,true);return
 case 'launch':case 'splitNow':
   if(marked.length<2){notify(L('请至少选择两个版本','Select at least two versions'));return}
   view([...marked]);return
 case 'versus':view([id,extra]);return
 case 'view':view([id]);return
 case 'unmark':marked=[];break
 case 'match':which=id;draw(true);return
 case 'report':{
    const a=document.createElement('a'),report=pairs(current).filter(z=>!which||z[2]===which).map(([x,y,k])=>[MATCH[k],x.name,y.name])
    a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
    a.download=L("BD2-查重结果.json","BD2-Matches.json");a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);return}
 case 'openAll':case 'foldAll':document.querySelectorAll('#results details').forEach(d=>d.open=k==='openAll');return
 case 'refresh':case 'verify':notify(await api('refresh',{verify:k==='verify'})?L("正在刷新","Refreshing…"):L("当前已在扫描，或尚未选择目录","Already scanning or no directory selected"));return
 case 'locateCSV':await api('locateCSV');return
 case 'reloadCSV':close();await act('refresh');return
 case 'config':popup(L("资料库设置","Library settings"),`<p>${L("当前 Mod 目录","Current Mods folder")}</p><p>${html(prefs.root||L("尚未设置","Not set"))}</p>
 <div class="choices">${btn('root','FolderOpen',L("更换目录","Change folder"))}${btn('verify','Fingerprint',L("完整校验","Full scan"))}${btn('open','Database',L("数据目录","Data folder"))}</div>
 <p><b>${L('角色对照表','Character table')} · ${data.csvCount}</b><br>${html(data.csvName)}<br>${L('替换程序旁的 CSV 后按 F5。格式错误时保留上次成功读取的内容。','Replace the CSV beside the app and press F5. Invalid edits keep the last working table.')}</p>
 ${data.csvWarning?`<p class="warn">${html(data.csvWarning)}</p>`:''}
 <div class="choices">${btn('locateCSV','FolderOpen',L('定位 CSV','Locate CSV'))}${btn('reloadCSV','RefreshCw',L('重新加载','Reload'))}</div>
 <p>${L("预览内核　Spine 4.1 与 4.2","Viewer · Spine 4.1 and 4.2")}<br>${L("视频与动图导出　","Animation export · ")}${engine?L("已找到 FFmpeg","FFmpeg available"):L("请将 ffmpeg.exe 放入 Tools 文件夹","Place ffmpeg.exe in the Tools folder")}<br>${L("分类、收藏、备注和语音绑定保存在程序旁的 Data 文件夹。","Favorites, notes and voice bindings are stored in Data beside the app.")}</p>
 <p>${L("查重按整包及核心资源比对。已启用的同名标记冲突会单独列出，不会自动删除文件。文件大小与修改时间都未变化时请使用完整校验。","Duplicate checks compare entire packages and assets. Active marker conflicts are listed separately. Nothing is deleted. Use a full scan after changes that preserve file size and date.")}</p><p>${html(statusText(state.error||''))}</p>
 <p>BD2pineViewer Lite 1.5.1 · <a href="LICENSE" target="_blank">Viewer</a> · <a href="viewer/assets/js/SPINE-RUNTIMES-LICENSE.txt" target="_blank">Spine</a> · <a href="LICENSE-Lucide.txt" target="_blank">Lucide</a> · <a href="https://browndust2-wiki.souseha.com/tw/get-image" target="_blank" rel="noreferrer">BD2DB</a></p>`);return
 case 'root':if(await api('root')){inbox=[];marked=[];reset();close();notify(L("正在切换目录","Changing folder…"))}return
 case 'intake':popup(L("导入前预览","Preview a package"),`<p>${L("选择新版本，查看它与库内版本的关系并直接分屏。候选包仅在本次会话暂存，不会写入游戏目录。","Compare a new version with your library. Packages are temporary and never installed in your game folder.")}</p><div class="actions">${btn('import:root','Folder',L("选择单个 Mod","Choose a folder"))}${btn('import:candidate','Archive',L("选择 ZIP","Choose ZIP"),'primary')}</div>`);return
 case 'import':{
    close();notify(L("请选择一个候选版本","Choose a package"))
    const item=await api('select',{kind:id});if(!item)return
    inbox.unshift(item);build();nav('inbox');details(item);return}
 default:return
 }
 draw()
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-do]');if(!el)return
 act(el.dataset.do).catch(e=>{if($('sheet').open)alert(e.message);else notify(e.message)})
})
document.addEventListener('keydown',e=>{
 if(e.key==='F5'){e.preventDefault();act('refresh').catch(e=>notify(e.message))}
 if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!$('sheet').open&&marked.length>1){e.preventDefault();act('launch').catch(e=>notify(e.message));return}
 if(e.ctrlKey&&e.code==='KeyK'){e.preventDefault();$('query').focus()}
 if(e.key==='Enter'&&e.target.matches('[role=button]'))e.target.click()
 if(e.key==='Escape'&&!$('sheet').open&&costume&&!$('query').value)act('back')
})
$('sheet').addEventListener('click',e=>{if(e.target===$('sheet')){
 const r=e.target.getBoundingClientRect()
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()
}})
$('magnify').innerHTML=icon('Search',18)
$('query').oninput=()=>{clearTimeout(window.delay);window.delay=setTimeout(()=>draw(true),95)}
$('sort').onchange=e=>{sort=e.target.value;if(sort!=='count')save('sort','',sort);draw(true)}
function meter(){
 const p=state.total?state.done/state.total:0
 $('progress').style.width=p*100+'%'
 $('meter').innerHTML=`<strong>${icon('HardDrive')}${L("本地资料库","Local library")}</strong>${rows.filter(active).length}${L(" 已启用　"," enabled · ")}${size(rows.reduce((a,b)=>a+b.size,0))}<br>${html(statusText(state.phase||''))} ${state.busy&&p?Math.round(p*100)+'%':''}`
}
async function poll(){
 try{
   state=await api('ping')
   if(rev!==state.revision){
     const start=rev===-1,pack=await api('list')
     data=pack.catalog
     covered.clear();heads.clear()
     for(const k of data.portraits)covered.add(k)
     for(const k of data.heads)heads.add(k)
     if(data.csvWarning&&data.csvWarning!==window.prevCSVWarning)notify(L('对照表读取提示 · ','Character table · ')+data.csvWarning)
     window.prevCSVWarning=data.csvWarning
     state=pack.status;rows=pack.rows;prefs=pack.prefs;rev=state.revision;engine=pack.encoder
     if(start||prefs.lang!==lang)applyLanguage(prefs.lang,false)
     build()
     if(start)nav('gallery');else draw()
   }
   meter()
 }catch(e){notify(L("服务未响应，请重新打开程序。","No response. Reopen the app. ")+e.message)}
 setTimeout(poll,state.busy?850:3000)
}
poll()
