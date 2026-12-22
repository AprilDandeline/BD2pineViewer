'use strict'
const {app, BrowserWindow, ipcMain, Menu} = require('electron')
// The viewer has its own controls. Prevent Alt from showing Electron's English menus.
if (process.platform === 'win32') Menu.setApplicationMenu(null)
const fs = require('fs')
const path = require('path')
// Packaged app and manager both use SpineViewer-anosu/ui-language.txt.
const file = path.join(app.isPackaged ? path.dirname(process.execPath) : __dirname, 'ui-language.txt')
let current = 'zh'
function read() {
  try {return fs.readFileSync(file,'utf8').trim()==='en'?'en':'zh'}
  catch (e) {return e.code==='ENOENT'?'zh':current}
}
function broadcast(code) {
  if (code===current) return
  current=code
  for(const win of BrowserWindow.getAllWindows()){
    if(!win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send('ui:language',code)
  }
}
current=read()
ipcMain.on('ui:initial',event=>{event.returnValue=current})
ipcMain.handle('ui:select',(_,code)=>{
  if(!['zh','en'].includes(code))return false
  const tmp=file+'.'+process.pid+'.tmp'
  try {
    fs.writeFileSync(tmp,code)
    fs.renameSync(tmp,file)
    broadcast(code)
    return true
  } catch (error) {
    console.error(error)
    return false
  }
})
fs.watchFile(file,{persistent:false,interval:600},()=>broadcast(read()))
app.on('will-quit',()=>fs.unwatchFile(file))
module.exports=(zh,en)=>current==='zh'?zh:en
