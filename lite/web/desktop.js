// The host locates this app window by a short-lived random title. It never accepts an HWND from script.
;(()=>{
 const base=new URL('.',document.currentScript.src)
 const role=location.pathname.endsWith('/compare.html')?'compare':location.pathname.endsWith('/viewer/index.html')?'viewer':'library'
 const nonce=crypto.randomUUID().replaceAll('-','').slice(0,18)
 const ticket='BD2pineViewer · '+nonce
 document.addEventListener('DOMContentLoaded',async()=>{
   await new Promise(r=>setTimeout(r,180))
   let original=document.title
   const watch=new MutationObserver(()=>{
     if(document.title!==ticket){original=document.title;document.title=ticket}
   })
   watch.observe(document.querySelector('title'),{childList:true,subtree:true,characterData:true})
   try{
     document.title=ticket
     const res=await fetch(new URL('api/window',base),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({role,nonce})})
     const info=await res.json()
     if(info)document.documentElement.dataset.frame=info.dark?'dark':'system'
   }catch{}finally{
     watch.disconnect()
     if(document.title===ticket)document.title=original
   }
 })
})()
