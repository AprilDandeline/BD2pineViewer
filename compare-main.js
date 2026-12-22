'use strict'
// The comparison process shares neither the single-viewer's lock nor its export state.
const {app, BrowserWindow, ipcMain, dialog, screen} = require('electron')
const path = require('path')
const fs = require('fs/promises')
const {randomUUID} = require('crypto')
const localize=require('./language')
const sessions = new Map()
const pending = []
let recent = null
const isSkeleton = s => typeof s === 'string' && path.isAbsolute(s) && /\.(skel|json)$/i.test(s)
function parse(args) {
  try {
    const request = JSON.parse(Buffer.from(args[args.indexOf('--bd2-compare')+1], 'base64').toString('utf8'))
    const {items, replace} = request
    if (!Array.isArray(items) || !items.every(x => isSkeleton(x.file) && typeof x.label === 'string')) return
    if (replace ? items.length === 1 : items.length >= 2 && items.length <= 6) return request
  } catch {}
}
function session(event) {
  const s = sessions.get(event.sender)
  if (!s) throw new Error(localize('窗口已关闭','Window closed'))
  return s
}
function open(request) {
  if (!request) return
  if (!app.isReady()) { pending.push(request); return }
  const {items, replace} = request
  if (replace) {
    const s = recent || Array.from(sessions.values()).pop()
    if (!s) {
      dialog.showMessageBox({type:'info',buttons:[localize('确定','OK')],message:localize('请先勾选 2 至 6 个 Mod 并开始对比，再单选替换 B 栏。','Start a comparison with 2–6 mods first. Then select one mod to replace B.')}).then(()=>{
        if (!sessions.size) app.quit()
      })
      return
    }
    s.items[1] = items[0]
    if (s.ready) s.win.webContents.send('compare:replace', items[0])
    if (s.win.isMinimized()) s.win.restore()
    s.win.show()
    s.win.focus()
    return
  }
  const area = screen.getPrimaryDisplay().workAreaSize
  const win = new BrowserWindow({
    width:Math.min(area.width,1500), height:Math.min(area.height,930),
    minWidth:840, minHeight:530, autoHideMenuBar:true, backgroundColor:'#202020',
    icon:path.join(__dirname,'assets','image','otogi.ico'),
    webPreferences:{preload:path.join(__dirname,'compare-preload.js'), sandbox:true,
      nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}
  })
  const wc = win.webContents
  const s = {win,items,ready:false,roots:new Map()}
  sessions.set(wc,s)
  recent = s
  win.on('focus',()=>{recent=s})
  win.on('closed',()=>{sessions.delete(wc); if (recent===s) recent=null})
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  wc.on('will-navigate',e=>e.preventDefault())
  win.loadFile(path.join(__dirname,'src','compare.html'))
}

ipcMain.handle('compare:init',event=>{
  const s=session(event)
  s.ready=true
  return s.items
})
ipcMain.handle('compare:choose',async event=>{
  const {filePaths}=await dialog.showOpenDialog(session(event).win,{
    title:localize('替换这一栏的骨架','Replace skeleton in this panel'),buttonLabel:localize('替换','Replace'),properties:['openFile'],filters:[{name:'Spine',extensions:['skel','json']}]
  })
  return filePaths[0]
})
ipcMain.handle('compare:load',async(event,index,file)=>{
  const s=session(event)
  if (!Number.isInteger(index) || index<0 || index>=s.items.length || !isSkeleton(file)) throw new Error(localize('需要 SKEL 或 JSON 文件','Choose a SKEL or JSON file'))
  const atlas=file.replace(/\.(skel|json)$/i,'.atlas')
  const token=randomUUID()
  const dir=path.dirname(file)
  const [data,text]=await Promise.all([fs.readFile(file),fs.readFile(atlas,'utf8').catch(
    err=>err.code==='ENOENT'?fs.readFile(atlas+'.txt','utf8'):Promise.reject(err))])
  s.roots.set(token,dir)
  return {data,text,token}
})
ipcMain.handle('compare:image',async(event,token,name)=>{
  const dir=session(event).roots.get(token)
  if (!dir || typeof name!=='string' || !/\.(png|webp|jpe?g)$/i.test(name)) throw new Error(localize('无效的图集贴图','Invalid atlas texture'))
  const file=path.resolve(dir,name)
  const relative=path.relative(dir,file)
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(localize('贴图不在骨架目录下','Texture is outside the skeleton folder'))
  return fs.readFile(file)
})
ipcMain.on('compare:release',(event,token)=>sessions.get(event.sender)?.roots.delete(token))
app.setPath('userData',path.join(app.getPath('userData'),'comparison'))
const req=parse(process.argv)
if (!req || !app.requestSingleInstanceLock(req)) app.quit()
else {
  app.on('second-instance',(_event,args,_cwd,extra)=>open(extra?.items?extra:parse(args)))
  app.whenReady().then(()=>{open(req);pending.splice(0).forEach(open)})
  app.on('window-all-closed',()=>app.quit())
}
