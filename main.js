const localize=require('./language')
if (process.argv.includes('--bd2-compare')) {
  require('./compare-main')
} else {
const { app, BrowserWindow, ipcMain, Menu, MenuItem, dialog } = require('electron');
const path = require('path');
const http = require("http");
const fs = require("fs");
const { execFile } = require('child_process');

// Configure environment

const CACHE_PATH = path.join(__dirname, 'cache');
const FFMPEG_PATH = path.join(__dirname, 'ffmpeg', 'ffmpeg.exe');

let win, sub;
let animation, exportDir;

// Handle single instance with file association
const gotTheLock = app.requestSingleInstanceLock();
let cliFilePath = process.argv.find(arg => /\.(skel|json)$/i.test(arg));

if (!gotTheLock) { app.quit() } else {
  app.on('second-instance', (event, argv, cwd) => {
    // Another instance launched with file
    const newFile = argv.find(arg => /\.(skel|json)$/i.test(arg));
    if (win && !win.isDestroyed()) {
      if(newFile) win.webContents.send('load-spine-file', path.resolve(newFile));
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
}

const createWindow = (log) => {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    frame: false,
    minWidth: 560,
    minHeight: 40,
    fullscreenable: false,
    autoHideMenuBar: true,
    webPreferences: {
      sandbox:true, preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      enableRemoteModule: false,
      backgroundThrottling: false
    },
    icon: path.join(__dirname, 'assets', 'image', 'otogi.ico')
  });

  win.on('maximize', () => {
    win.webContents.send('set-maximized-icon');
  });

  win.on('unmaximize', () => {
    win.webContents.send('set-unmaximized-icon');
  });

  win.loadFile(path.join(__dirname,'src','index.html')).then(() => {
    // win.webContents.openDevTools();
    win.webContents.send('debug', log);
    
    // Load CLI file if provided
    if (cliFilePath) {
      win.webContents.send('load-spine-file', path.resolve(cliFilePath));
    }

    sub = new BrowserWindow({
      width: 530,
      height: 300,
      frame: false,
      parent: win,
      modal: true,
      show: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      autoHideMenuBar: true,
      webPreferences: {
        sandbox:true, preload: path.join(__dirname, 'preload.js')
      }
    });
    sub.on('close', (ev) => {
      if (win && !win.isDestroyed() && !win.closing) {
        ev.preventDefault()
        if (!exportDir) { sub.hide(); win.webContents.send('export-window-closed') }
      }
    })
    win.on('close',()=>{win.closing=true})
    sub.loadFile('./src/pages/export.html').then(() => {
      ipcMain.on('open-export-window', (ev, animations) => {
        sub.webContents.send('receive-export-animations', animations);
        sub.show();
      });
      ipcMain.on('close-export-window', () => {
        if (exportDir) return;
        sub.hide();
        win.webContents.send('export-window-closed');
      });
      ipcMain.on('send-export-progress', (ev, data) => {
        sub.webContents.send('set-export-progress', data);
      });
      ipcMain.on('send-export-options', (ev, options) => {
        win.webContents.send('receive-export-options', options);
      });
    });
  });
};

// Create local HTTP server
const server = http.createServer((req, res) => {
  let filePath;
  try { filePath = decodeURIComponent(req.url.slice(1)); }
  catch { res.writeHead(400); res.end(); return; }
  if (!path.isAbsolute(filePath) || !/\.(atlas(\.txt)?|skel|json|webp|png|jpe?g)$/i.test(filePath) || filePath.includes('\0')) {
    res.writeHead(404); res.end(); return;
  }
  let fileExists;
  if (filePath.endsWith('.atlas')) {
    let txtPath = filePath + '.txt';
    filePath = (fs.existsSync(filePath) && filePath) || (fs.existsSync(txtPath) && txtPath);
    fileExists = !!filePath;
  } else {
    fileExists = fs.existsSync(filePath);
  }
  if (!fileExists) {
    res.writeHead(404);
    res.end('File not found');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(500);
      res.end('Error loading file');
      return;
    }
    res.writeHead(200);
    res.end(data);
  });
});

server.listen(0, 'localhost', () => {});

app.whenReady().then(() => {
  let log = {};
  if (!fs.existsSync(CACHE_PATH)) {
    fs.mkdirSync(CACHE_PATH, { recursive: true });
  }
  if (!fs.existsSync(FFMPEG_PATH)) {
    log.error = localize('找不到 FFmpeg，无法导出动画。','FFmpeg not found. Animation export is unavailable.');
  }

  createWindow(log);

  ipcMain.handle('port', () => server.address().port);
  ipcMain.on('minimize', () => win.minimize());
  ipcMain.on('toggle-maximize', () => win.isMaximized() ? win.unmaximize() : win.maximize());
  ipcMain.on('close', () => win.close());
  ipcMain.on('show-context-menu', (ev) => {
    const contextMenu = new Menu();
    contextMenu.append(new MenuItem({
      label: localize('复制画面','Copy image'),
      click: () => {
        win.webContents.send('copy-image');
      }
    }));
    contextMenu.popup(win, ev.x, ev.y);
  });

  // Export GIF related
  ipcMain.handle('select-export-path', () => {
    const exportPath = dialog.showOpenDialogSync(win, {
      title: localize('选择输出目录','Choose output folder'), buttonLabel: localize('选择','Select'),
      properties: ['openDirectory']
    });
    return exportPath ? exportPath[0] : '';
  });
  function finish(error) {
    const folder = exportDir
    exportDir = null
    if (folder) fs.rm(folder, {recursive:true, force:true}, ()=>{})
    if (sub && !sub.isDestroyed()) sub.webContents.send('export-complete',error || '')
    if (win && !win.isDestroyed()) win.webContents.send('export-complete',error || '')
  }
  ipcMain.handle('prepare-export', (ev, name) => {
    if (exportDir) throw Error(localize('已有导出任务','Export already running'))
    animation = name.replace(/[\\/:"*?<>|\x00-\x1f]/g,'_').replace(/[. ]+$/g,'') || 'animation'
    exportDir = fs.mkdtempSync(path.join(CACHE_PATH,'frames-'))
  })
  ipcMain.handle('save-image', (ev,image)=>saveBase64Image(image))
  ipcMain.handle('abort-export', (ev,message)=>finish(message || localize('导出中断','Export interrupted')))
  ipcMain.handle('ffmpeg',async (ev,o)=>{
    if(!exportDir) throw Error(localize('导出目录没有准备好','Export folder is not ready'))
    const fmt=o.format
    if(!['GIF','APNG','MP4'].includes(fmt) || !(o.framerate>=1 && o.framerate<=60))
      throw Error(localize('导出参数无效','Invalid export settings'))
    const args=['-y','-loglevel','error','-framerate',String(o.framerate),'-i',path.join(exportDir,'%05d.png')]
    if(fmt==='MP4') args.push('-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-pix_fmt','yuv420p','-crf','17')
    if(fmt==='GIF') args.push('-vf','split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse')
    if(fmt==='APNG') args.push('-plays','0','-f','apng')
    args.push(path.join(o.output,animation+'.'+fmt.toLowerCase()))
    await new Promise(resolve=>{
      execFile(FFMPEG_PATH,args,{windowsHide:true},(error,stdout,stderr)=>{
        finish(error ? String(stderr||error.message).slice(-600) : '')
        resolve()
      })
    })
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Save base64 image to local file
function saveBase64Image(image) {
  const base64Image = image.data.split(';base64,').pop();
  const imageBuffer = Buffer.from(base64Image, 'base64');

  if (!exportDir || !/^\d+$/.test(image.index)) throw Error(localize('无效的帧序号','Invalid frame index'))
  fs.writeFileSync(path.join(exportDir, `${image.index}.png`), imageBuffer);

  return true;
}
}
