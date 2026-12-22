const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('comparison',{
  init:()=>ipcRenderer.invoke('compare:init'),
  choose:()=>ipcRenderer.invoke('compare:choose'),
  load:(i,file)=>ipcRenderer.invoke('compare:load',i,file),
  image:(token,name)=>ipcRenderer.invoke('compare:image',token,name),
  release:token=>ipcRenderer.send('compare:release',token),
  onReplace:callback=>ipcRenderer.on('compare:replace',(_,item)=>callback(item))
})

contextBridge.exposeInMainWorld('uiLanguage',{
  initial:ipcRenderer.sendSync('ui:initial'),
  choose:code=>ipcRenderer.invoke('ui:select',code),
  changed:cb=>ipcRenderer.on('ui:language',(_,code)=>cb(code))
})
