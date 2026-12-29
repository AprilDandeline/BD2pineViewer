'use strict'
;(()=>{
 const home=new URL('../',location.href),id=new URL(location.href).searchParams.get('view')
 const key='open:'+id
 const items=JSON.parse(sessionStorage.getItem(key)||localStorage.getItem(key)||'[]')
 if(id&&items.length){sessionStorage.setItem(key,JSON.stringify(items));localStorage.removeItem(key)}
 const url=p=>new URL(p,home).href
 async function api(k,p={}){
   const r=await fetch(url('api/'+k),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)})
   const x=await r.json()
   if(!r.ok)throw Error(x.error||L("本地服务不可用","Local service unavailable"))
   return x
 }
 const L=(zh,en)=>cfg.lang==='en'?en:zh
 let cfg={},langcb=()=>{},msg=new BroadcastChannel('bd2-lang')
 const ready=api('prefs').then(x=>{cfg=x;if(cfg.lang)langcb(cfg.lang);return cfg})
 setInterval(()=>api('ping').catch(()=>{}),15000)
 window.uiLanguage={initial:'zh',changed:f=>{langcb=f;if(cfg.lang)f(cfg.lang)},choose:async code=>{
   await api('set',{key:'lang',value:code});cfg.lang=code;langcb(code);msg.postMessage(code);return true}}
 msg.onmessage=e=>{cfg.lang=e.data;langcb(e.data)}
 window.bd2Store={
   getItem:k=>cfg.kv?.['ui:'+k]??localStorage.getItem(k),
   setItem(k,v){localStorage.setItem(k,v);if(cfg.kv)cfg.kv['ui:'+k]=v;api('set',{key:'kv',id:'ui:'+k,value:v}).catch(console.warn)},
   removeItem(k){localStorage.removeItem(k);if(cfg.kv)delete cfg.kv['ui:'+k];api('set',{key:'kv',id:'ui:'+k,value:null}).catch(console.warn)}
 }
 const choose=async()=>{try{const file=await api('select',{kind:'skel'});return file?url(file):null}catch(e){alert(e.message)}}
 const image=async u=>{const r=await fetch(u);if(!r.ok)throw Error(L("找不到文件 ","File not found · ")+u.split('/').pop());return r.arrayBuffer()}
 const resolve=async file=>{
   const item=await api('resolve',{name:file.name,bytes:file.size,mtime:file.lastModified})
   return item?url(item):await choose()
 }
 const channel=new BroadcastChannel('bd2-replace')
 window.comparison={init:async()=>{await ready;return items.map(e=>({...e,file:url(e.file)}))},
   choose,resolve,release(){},
   async load(i,f){const atlas=f.replace(/\.(skel|json)$/i,'.atlas')
     return {token:atlas,text:new TextDecoder().decode(await image(atlas)),data:await image(f)}},
   image:(atlas,n)=>image(new URL(n.split(/[\\/]/).map(encodeURIComponent).join('/'),atlas)),
   onReplace(f){channel.onmessage=e=>{if(e.data.target===id){f({...e.data.item,file:url(e.data.item.file)});channel.postMessage('ok')}}}
 }
 let copy,receive,complete,closed,job,dialog
 function exportUI(anims){
   const d=dialog=document.createElement('dialog')
   d.className='lite-modal';document.body.append(d)
   d.innerHTML='<h2>'+L("导出动画","Export animation")+'</h2><label>'+L("主轨动作","Main track")+'<select id="outAnim"></select></label><label>'+L("格式","Format")+'<select id="outFormat"><option>mp4</option><option>gif</option><option>apng</option></select></label><label>'+L("帧率","FPS")+'<input type="number" min="1" max="120" value="30" id="fps"></label><div id="outProgress">'+L("使用本机 FFmpeg 编码，完成后由浏览器保存。","Local FFmpeg encodes the animation. Your browser saves the file.")+'</div><footer><button id="dismiss">'+L("关闭","Close")+'</button><button id="outStart">'+L("开始导出","Export")+'</button></footer>'
   const pick=d.querySelector('select')
   anims.forEach(a=>pick.add(new Option(a.name+' · '+a.duration+' s',a.name)))
   if(typeof renderList!=='undefined'&&renderList[0]?.state.getCurrent(0))pick.value=renderList[0].state.getCurrent(0).animation.name
   d.querySelector('#dismiss').onclick=()=>d.close()
   d.onclose=()=>{closed?.();dialog=null;d.remove()}
   d.oncancel=e=>{if(job)e.preventDefault()}
   d.querySelector('#outStart').onclick=()=>{
     const a=anims.find(a=>a.name===pick.value),fps=+d.querySelector('#fps').value
     if(!a||!(fps>=1&&fps<=120))return
     for(const el of d.querySelectorAll('input,button,select'))el.disabled=true
     receive({animation:a.name,duration:+a.duration,format:d.querySelector('#outFormat').value,framerate:fps,output:''})
   }
   d.showModal()
 }
 function done(text){
   complete?.();if(!dialog)return
   dialog.querySelector('#outProgress').textContent=text
   dialog.querySelector('#dismiss').disabled=false
 }
 const voice=new Audio(),langs=['ja','ko','zh'],stem=items[0]?.file.split('/').pop().replace(/\.(json|skel)$/i,'')
 let muted=false,language='ja',clip='',voiceKey=''
 const voicePath=()=>{
   const name=clip.toLowerCase()
   const auto=items[0]?.audio?.find(a=>a.path.toLowerCase().replaceAll('\\','/').replace(/\.(wav|ogg|m4a|mp3)$/,'').endsWith('audio/'+language+'/'+name))
   return cfg.voice?.[voiceKey+'|'+language]||auto?.url
 }
 function playVoice(){
   const file=voicePath();voice.pause()
   if(!file||muted)return
   voice.src=url(file);voice.play().catch(()=>{})
 }
 function onClip(name,src){
   if(!name)return
   clip=name;voiceKey=(items[0]?.file?.split('/')[1]||'')+'|'+(src?src.split('/').pop().split('.')[0]:stem)+'|'+name
   playVoice()
 }
 function voiceUI(){
   const d=document.createElement('dialog');d.className='lite-modal'
   d.innerHTML='<h2>'+L("本地语音","Local voice")+'</h2><div id="clipName"></div><label>'+L("语种","Language")+'<select><option value="ja">'+L("日语","Japanese")+'</option><option value="ko">'+L("韩语","Korean")+'</option><option value="zh">'+L("中文","Chinese")+'</option></select></label><p></p><footer><button id="listen">'+L("试听","Listen")+'</button><button id="unbind">'+L("解除","Unlink")+'</button><button id="bind">'+L("选择音频","Choose audio")+'</button><button id="exitVoice">'+L("关闭","Close")+'</button></footer>'
   document.body.append(d)
   const s=d.querySelector('select'),bind=d.querySelector('#bind'),key=voiceKey
   s.value=language
   const name=d.querySelector('#clipName')
   name.textContent=clip?L("最近动作　","Last animation · ")+clip:L("先触发一个动作，再打开此面板绑定语音。","Play an action before assigning a voice clip.")
   const reflect=()=>{
     bind.disabled=!key;const file=cfg.voice?.[key+'|'+language]
     d.querySelector('p').textContent=file?L("已绑定本地语音。","Local voice clip assigned."):L("自动匹配 audio/","Auto match audio/")+language+L("/动作名.ogg，也可以手动选择。","/animation.ogg or choose a file manually.")
     d.querySelector('#unbind').disabled=!file
   }
   s.onchange=()=>{language=s.value;bd2Store.setItem('voice-lang',language);reflect()}
   async function associate(file){
     const id=key+'|'+language
     await api('set',{key:'voice',id,value:file})
     cfg.voice[id]=file;reflect()
   }
   bind.onclick=async()=>{try{const f=await api('select',{kind:'sound'});if(f)await associate(f)}catch(e){alert(e.message)}}
   d.querySelector('#unbind').onclick=()=>associate('')
   d.querySelector('#listen').onclick=()=>{const path=cfg.voice?.[key+'|'+language]||voicePath();if(path){voice.src=url(path);voice.play().catch(()=>alert(L("音频格式不可用","Unsupported audio format")))}}
   d.querySelector('#exitVoice').onclick=()=>d.close()
   d.onclose=()=>d.remove()
   reflect();d.showModal()
 }
 window.preload={title:items[0]?.label,
  hangulFont:url('malgun.ttf'),choose,resolve,voiceUI,onClip,stopVoice(){voice.pause()},toggleMute(){muted=!muted;if(muted)voice.pause();return muted},
  onLoadSpineFile(f){document.addEventListener('DOMContentLoaded',async()=>{
     await ready
     language=bd2Store.getItem('voice-lang')||'ja'
     for(const [el,key] of [['auto','bd2:dating:auto'],['cover','bd2:dating:extend'],['wait','bd2:wait']]){
       const t=document.getElementById('date-'+el);if(t&&bd2Store.getItem(key)!=null)t.checked=bd2Store.getItem(key)==='1'
     }
     if(items[0])f(url(items[0].file))
   })},
  async datingManifest(s){
    const [,uid,...path]=new URL(s).pathname.split('/media/').length===2?['',...new URL(s).pathname.split('/media/')[1].split('/')]:[]
    if(!uid)return null
    const d=await api('manifest',{id:uid,path:decodeURIComponent(path.join('/'))})
    if(d)for(const k of ['base','middle','author'])if(d[k])d[k]=url(d[k])
    return d
  },
  onDebug(){},onCopyImage(f){copy=f},
  showContextMenu(){copy?.()},toggleMaximize(){document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()},
  onReceiveExportOptions(f){receive=f},onExportWindowClosed(f){closed=f},onExportComplete(f){complete=f},
  openExportWindow:exportUI,async prepareExport(){job=await api('prepare')},
  sendExportProgress(o){if(dialog)dialog.querySelector('#outProgress').textContent=o.step===0?L("正在准备 ","Preparing ")+o.frameNumber+L(" 帧"," frames"):o.step===1?L("已渲染 ","Rendered ")+o.frameIndex+L(" 帧"," frames"):L("编码中…","Encoding…")},
  async saveImage(o){
    const png=new Blob([Uint8Array.from(atob(o.data.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/png'})
    const r=await fetch(url('frame/'+job+'/'+o.index),{method:'POST',body:png})
    if(!r.ok)throw Error(L("写入导出帧失败","Could not write frame"))
  },
  async executeExport(o){
    const path=await api('encode',{id:job,format:o.format,fps:o.framerate})
    const a=document.createElement('a');a.href=url(path);a.download=o.animation.replace(/[<>:"/\\|?*]/g,'_')+'.'+o.format;a.click()
    const uid=job;job=null;setTimeout(()=>api('cancel',{id:uid}).catch(()=>{}),90000)
    done(L("编码完成，已交给浏览器保存。","Encoded. Your browser will save the file."))
  },
  async abortExport(reason){if(job)await api('cancel',{id:job});job=null;done(reason)}
 }
})()

