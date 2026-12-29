// 事件监听 — 适配 spine-webgl 4.1 / 4.2 渲染核心

// 监听拖拽文件
getById('main').addEventListener('dragover', (ev) => {
    if (isExporting) return
    ev.preventDefault()
    getById('mask').style.display = 'flex'
})

getById('mask').addEventListener('dragleave', (ev) => {
    ev.preventDefault()
    getById('mask').style.display = 'none'
})

getById('main').addEventListener('drop', async (ev) => {
    if (isExporting) return
    ev.preventDefault()
    getById('mask').style.display = 'none'
    const drops=Array.from(ev.dataTransfer.files).filter(f=>/\.(skel|json)$/i.test(f.name))
    if(!drops.length)return
    const files=[]
    for(const file of drops){
      const path=await preload.resolve(file)
      if(path)files.push(path)
    }
    if(files.length)loadFiles(files)
})

// 监听命令行加载的文件
preload.onLoadSpineFile(async (filePath) => {
    if (isExporting) return;
    const fileUrls = await getUrlsByPaths([filePath]);
    loadFiles(fileUrls);
});

// 监听叠加
getById('superposition').addEventListener('click', (ev) => {
    superposition = ev.target.checked
})

// 监听选择文件
fileInput.addEventListener('change', async () => {
    if (fileInput.files.length > 0) {
        let filePaths = (await Promise.all(Array.from(fileInput.files).map(f => preload.resolve(f)))).filter(Boolean)
        let fileUrls = await getUrlsByPaths(filePaths)
        loadFiles(fileUrls)
    }
})

// 监听选择背景色
colorInput.addEventListener('input', () => {
    // 背景色在渲染循环读取 colorInput.value
})

// 监听窗口大小改变
let resizeTimer, resizeTimer2;
const sceneObserver = new ResizeObserver(() => {
    clearTimeout(resizeTimer)
    clearTimeout(resizeTimer2)
    app.view.style.opacity = '0'
    getById('resolution').style.display = 'block'
    getById('resolution-width').innerText = app.renderer.width
    getById('resolution-height').innerText = app.renderer.height
    resizeTimer = setTimeout(() => {
        getById('resolution').style.display = 'none'
    }, 1500)
    resizeTimer2 = setTimeout(() => {
        app.view.style.opacity = '1'
    }, 100)
});
sceneObserver.observe(scene);

// 监听选择AlphaMode
const alphaModeOptions = document.querySelectorAll('input[name="alpha-mode"]')
alphaModeOptions.forEach((radio) => {
    radio.addEventListener('click', (ev) => {
        if (ev.target.checked) {
            alphaMode = +ev.target.value
            setAlphaMode(alphaMode)
            getById(ev.target.id + '-label').classList.add('checked')
            alphaModeOptions.forEach(option => {
                if (option !== ev.target) {
                    getById(option.id + '-label').classList.remove('checked')
                }
            })
        }
    })
})

// 监听背景透明
getById('bg-transparent').addEventListener('click', (ev) => {
    if (ev.target.checked) {
        colorInput.disabled = true
    } else {
        colorInput.disabled = false
    }
})

// 监听缩放滑块
zoomInput.addEventListener('input', () => {
    let scale = +zoomInput.value / 100
    setZoom(scale)
    getById('zoom-show').innerText = zoomInput.value + '%'
})

// 监听速度滑块
speedInput.addEventListener('input', () => {
    let speed = +speedInput.value
    setSpeed(speed)
    if(speed>0) currentSpeed = speed
    getById('speed-show').innerText = (+speedInput.value).toFixed(2) + 'x'
})

// 监听mix time滑块
mixInput.addEventListener('input', () => {
    let mix = +mixInput.value
    setMix(mix)
    getById('default-mix-show').innerText = mix.toFixed(1) + 's'
})

// 监听track选择
document.querySelectorAll('input[name="track"]').forEach(t => {
    t.addEventListener('change', () => {
        track.current = +t.value
        const selected = track[t.value]
        document.querySelectorAll('input[name="animation"]').forEach(a => {
            a.checked = a.value === selected
        })
        syncTrackCtrl()
    })
})

// ---- 逐轨叠加控制（alpha + 混合模式）----
function syncTrackCtrl() {
    const cur = track.current
    const tcCur = getById('tc-cur')
    if (tcCur) tcCur.innerText = String(cur)
    const alphaEl = getById('track-alpha')
    const alphaVal = getById('track-alpha-val')
    const blendEl = getById('track-blend')
    if (alphaEl && alphaVal) {
        const a = getTrackAlpha(cur)
        alphaEl.value = Math.round(a * 100)
        alphaVal.innerText = a.toFixed(2)
    }
    if (blendEl) {
        // 独立实例叠加：每层是完整骨架透明叠加，混合模式不再适用
        blendEl.style.display = 'none'
        alphaEl.disabled = false
        if (cur === 0) {
            getById('tc-hint').innerText = tr('基础层','Base')
        } else {
            getById('tc-hint').innerText = tr('独立层(透明叠加)','Overlay')
        }
    }
}

getById('track-alpha').addEventListener('input', ev => {
    const a = +ev.target.value / 100
    getById('track-alpha-val').innerText = a.toFixed(2)
    setTrackAlpha(track.current, a)
})

getById('track-blend').addEventListener('change', ev => {
    setTrackBlend(track.current, ev.target.value)
})

// 初始同步控制条（默认 track 0）
// 注意：setTrackAlpha 等定义在 operator.js（本脚本之后加载），需等 DOM 就绪再同步
document.addEventListener('DOMContentLoaded', syncTrackCtrl)

// 监听右键菜单
scene.addEventListener('contextmenu', (ev) => {
    ev.preventDefault()
    preload.showContextMenu(ev)
})

preload.onCopyImage(() => {
    app.view.toBlob(blob => {
        navigator.clipboard.write([new ClipboardItem({'image/png': blob})])
    })
})

// 监听接收导出选项
preload.onReceiveExportOptions(exportAnimation)

preload.onExportComplete(() => {
    exporting = false
    renderList.forEach(a => a.autoUpdate = true)
})

preload.onExportWindowClosed(() => {
    isExporting = false
})

preload.onDebug(console.log)




document.addEventListener('ui-language',()=>syncTrackCtrl())
