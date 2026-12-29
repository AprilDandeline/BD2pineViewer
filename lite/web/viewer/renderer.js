// Each entry keeps its own version-specific Spine WebGL objects.
// ---- 全局变量(与旧版一致, 供 listener.js / operator.js 使用) ----
let scene = getById('scene')
let fileInput = getById('fileInput')
let colorInput = getById('colorInput')
let zoomInput = getById('zoom')
let speedInput = getById('speed')
let mixInput = getById('default-mix')
let skinList = getById('skins')
let animationList = getById('animations')
let slotList = getById('slots')
let alphaMode = 1
let slotIndex = 0
let availableAnimations = []
let slots = []
let isExporting = false
let track = {current: 0}
let superposition = false
let currentSpeed = 1
let exporting = false

// ---- Spine canvas + 渲染上下文 ----
const cv = document.createElement('canvas');
cv.id = 'cv';
scene.appendChild(cv);
cv.style.width = '100%';
cv.style.height = '100%';
cv.style.display = 'block';
cv.style.cursor = 'grab';

let gl = null;
const glTextures = [];               // setAlphaMode 用
let panX = 0, panY = 0, zoomF = 1;
let base = {x: 0, y: 0, w: 100, h: 100};
let last = 0;
// 当前加载的骨架文件名(不含扩展名), 用于按 mod 类型决定初始显示大小。
let currentSkin = null;
let currentStem = '';
// 约会/开场动画(插图)类 mod: 文件名 illust_dating* 或 specialillust* → 实际显示为原生 50%。
const isIllust = (stem) => /^(illust_dating|specialillust)/i.test(stem);
const INITIAL_SCALE = (stem) => isIllust(stem) ? 0.5 : 1.0;

function loadTex(url) {
    return new Promise((res, rej) => {
        const i = new Image();
        i.crossOrigin = 'anonymous';
        const t = setTimeout(() => {i.onload = i.onerror = null; i.src = ''; rej(new Error('Missing texture (timeout): ' + url))}, 30000);
        i.onload = () => {clearTimeout(t); res(i)};
        i.onerror = () => {clearTimeout(t); rej(new Error('Missing texture: ' + url))};
        i.src = url;
    });
}

// ---- 兼容 pixi Skeleton 包装(供 operator.js / listener.js 的旧接口) ----
const renderList = [];   // = app.stage.children
function makeEntry(model) {
    const {skel, state} = model
    const e = {
        ...model,
        autoUpdate: true,
        update(dt) {
            state.update(dt)
            state.apply(skel)
            SpineRuntime.updateWorld(e, dt * state.timeScale)
        },
        get skeleton() { return skel },
    };
    // scale 兼容: a.scale.x = v
    e.scale = {
        get x() { return skel.scaleX }, set x(v) { skel.scaleX = v },
        get y() { return skel.scaleY }, set y(v) { skel.scaleY = v },
    };
    // position 兼容: a.position.set(x, y)
    e.position = {
        set: (x, y) => { skel.x = x; skel.y = y },
        get x() { return skel.x }, get y() { return skel.y },
    };
    return e;
}

// ---- 文件加载(旧版接口 loadFiles(fileUrls)) ----
const dirOf = (u) => u.slice(0, u.lastIndexOf('/') + 1);
const baseOf = (n) => n.replace(/\.(atlas\.txt|atlas|skel\.bytes|skel|bytes|json)$/i, '').split('/').pop();

// Some Electron 22 installations fail while selecting fallback glyphs for Hangul.
// Load the installed font only for affected models. No asset identifiers are changed.
let hangulReady
async function prepareLabels(entries) {
    // Some slot names include isolated Jamo such as U+3163.
    const korean = /[\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\uac00-\ud7ff\uffa0-\uffdc]/
    if (!entries.some(({data}) => [data.slots,data.bones,data.animations,data.skins]
        .some(group=>group.some(item=>korean.test(item.name))))) return
    hangulReady ??= (async () => {
        try {
            const font = await new FontFace('BD2Hangul', 'url("' + preload.hangulFont + '")',
                {unicodeRange:'U+1100-11FF,U+3130-318F,U+A960-A97F,U+AC00-D7FF,U+FFA0-FFDC'}).load()
            document.fonts.add(font)
        } catch { /* Non-standard Windows install: use the normal system font stack. */ }
    })()
    await hangulReady
}

let loading = false;
let pendingFiles = null;
const loadFiles = async (fileUrls) => {
    if (loading) { pendingFiles=fileUrls; return }
    loading=true
    const count=glTextures.length
    const previous=currentStem
    let committed=false
    try {
        if (!fileUrls.length) return;
        const srcs = fileUrls.filter(url => /\.(skel|json)$/i.test(url))
        if (!srcs.length) {
            alert(tr('未找到 .skel 或 .json 骨架文件。','No .skel or .json file found.'))
            return
        }
        const atlases = fileUrls.filter(url => /\.atlas(\.txt)?$/i.test(url))
        const entries = []
        for (const sUrl of srcs) {
            const isBinary = /\.skel$/i.test(sUrl)
            const response = await fetch(sUrl)
            if (!response.ok) throw new Error('Skeleton file not found')
            const raw = isBinary ? new Uint8Array(await response.arrayBuffer()) : await response.json()
            const stem = sUrl.replace(/\.(skel|json)$/i, '')
            let atlasUrl = atlases.find(u => u.replace(/\.atlas(\.txt)?$/i,'').toLowerCase() === stem.toLowerCase())
            if (!atlasUrl && atlases.length===1 && srcs.length===1) atlasUrl=atlases[0]
            if (!atlasUrl) atlasUrl = stem + '.atlas' // local server also resolves .atlas.txt
            const atlasResponse = await fetch(atlasUrl)
            if (!atlasResponse.ok) {
                alert(tr('未在骨架旁找到同名 .atlas 或 .atlas.txt 图集。','No matching .atlas or .atlas.txt file found.'))
                return
            }
            const built = await SpineRuntime.build(cv, {alpha:true,preserveDrawingBuffer:true},
                await atlasResponse.text(), raw, isBinary, name => {
                    const parts = name.split(/[\\/]/)
                    if (parts.some(n => n==='..' || !n || n.includes(':'))) throw new Error('Invalid texture path')
                    return loadTex(dirOf(atlasUrl) + parts.map(encodeURIComponent).join('/'))
                })
            built.skeletonUrl = sUrl
            await DatingManifest.attach(built)
            entries.push(built)
            glTextures.push(...built.textures)
        }
        await prepareLabels(entries)
        const keepDating = DatingPanel.enabled()
        DatingPanel.close()
        gl = entries[0].ctx.gl
        currentStem = baseOf(srcs[0])
        if(!superposition) {
            for(const t of glTextures.splice(0,count)) t.dispose()
            slots.length=0
            track={current:0}
            for(let i=0;i<=6;i++) { trackAlpha[i]=1; trackBlend[i]=undefined }
            getById('animation-track0').checked=true
            syncTrackCtrl()
        }
        committed=true
        onLoaded(entries);
        getById('spine-version').textContent='Spine '+[...new Set(renderList.map(e=>e.version))].join(' / ')
        window.fileUrls=fileUrls
        DatingPanel.loaded(entries, keepDating && !superposition)
        console.info('[SpineViewer] Loaded',entries.map(e=>e.version).join(' / '))
    } catch (e) {
        currentStem=previous
        console.error('Load failed:', e);
        alert(tr('载入失败。','Load failed. ') + uiError(e));
    } finally {
        if (!committed) for (const t of glTextures.splice(count)) t.dispose()
        loading=false
        if(pendingFiles){const next=pendingFiles;pendingFiles=null;loadFiles(next)}
    }
};

// ---- 加载完成: 重建/追加 UI + 构建 skeleton 包装 ----
function onLoaded(builtList) {
    const first = builtList[0];
    const data = first.data;

    // 皮肤列表
    const skins = [];
    for (const b of builtList) for (const s of b.data.skins) if (!skins.includes(s.name)) skins.push(s.name);

    // 动画列表(并集, 保序)
    const animsMap = new Map();
    const sources = superposition ? [...renderList.filter(e => !e.wbTrack), ...builtList] : builtList
    for (const b of sources) for (const a of b.data.animations) {
        animsMap.set(a.name, Math.max(animsMap.get(a.name) || 0, +a.duration.toFixed(3)));
    }

    if (!superposition) {
        slotIndex = 0
        skinList.innerHTML = ''
        slotList.innerHTML = ''
        animationList.innerHTML = ''
        renderList.length = 0
    } else {
        animationList.innerHTML = ''
    }

    // 皮肤(追加)
    let existedSkins = Array.from(skinList.children).map(li => li.children[0].value)
    skins.forEach(s => {
        if (existedSkins.includes(s)) return
        const li = createTag('li')
        const label = createTag('label')
        const input = createTag('input')
        label.setAttribute('for', `skin-${s}`)
        input.setAttribute('id', `skin-${s}`)
        input.setAttribute('value', s)
        input.setAttribute('type', 'radio')
        input.setAttribute('name', 'skin')
        input.addEventListener('change', toggleSkin)
        input.classList.add('list-option')
        if (skinList.innerHTML === '') input.checked = true
        label.textContent = s
        li.append(input)
        li.append(label)
        skinList.append(li)
    })

    // 动画(重建为并集)
    availableAnimations = [...animsMap].map(([n, d]) => ({name: n, duration: d.toFixed(3)}));
    availableAnimations.forEach(a => {
        const li = createTag('li')
        const label = createTag('label')
        const span = createTag('span')
        const input = createTag('input')
        label.setAttribute('for', `animation-${a.name}`)
        input.setAttribute('id', `animation-${a.name}`)
        input.setAttribute('value', a.name)
        input.setAttribute('type', 'checkbox')
        input.setAttribute('name', 'animation')
        input.addEventListener('click', toggleAnimation)
        input.classList.add('list-option')
        span.innerText = a.duration + 's'
        label.textContent = a.name
        label.append(span)
        li.append(input)
        li.append(label)
        animationList.append(li)
    })

    // 槽位(追加)
    for (const b of builtList) {
        for (const slot of b.skel.slots) {
            const li = createTag('li')
            const title = createTag('span')
            const div = createTag('div')
            const label = createTag('label')
            const input = createTag('input')
            const value = createTag('span')
            title.classList.add('slot-title')
            div.classList.add('slot-alpha')
            value.classList.add('slot-alpha-value')
            label.setAttribute('for', `${slotIndex}-${slot.data.name}`)
            input.setAttribute('id', `${slotIndex++}-${slot.data.name}`)
            input.setAttribute('type', 'range')
            input.setAttribute('name', 'slot')
            input.setAttribute('value', (slot.color.a * 100).toFixed())
            input.setAttribute('min', '0')
            input.setAttribute('max', '100')
            input.setAttribute('step', '1')
            title.innerText = slot.data.name
            label.innerText = 'Α:'
            value.innerText = slot.color.a.toFixed(2)
            div.append(label)
            div.append(input)
            div.append(value)
            li.append(title)
            li.append(div)
            input.addEventListener('input', () => {
                const alpha = +input.value / 100
                slot.color.a = alpha
                value.innerText = alpha.toFixed(2)
            })
            slotList.append(li)

            slots.push({slot, inputTag: input, valueTag: value})
        }
    }

    // 构建渲染条目
    const newEntries = builtList.map(b => {
        const e = makeEntry(b);
        e.state.timeScale = +speedInput.value;
        e.state.data.defaultMix = +mixInput.value;
        return e;
    });
    renderList.push(...newEntries);

    // 播放默认动画(仅新条目; 叠加时不打扰已有条目)
    const curSkin = [...skins].find(s => s !== 'default') || skins[0] || 'default';
    setSkin(curSkin);
    const idle = pickIdle(data);
    if (idle) {
        if (!superposition) {
            track[0]=idle
            for (const input of animationList.querySelectorAll('input')) input.checked=input.value===idle
            for (const input of skinList.querySelectorAll('input')) input.checked=input.value===curSkin
        }
        for (const e of newEntries) {
            e.state.timeScale = +speedInput.value;
            const name = e.data.findAnimation(idle) ? idle : pickIdle(e.data)
            if (name) e.state.setAnimation(0, name, true)
        }
    }
    if (!superposition) fit();
}

function pickIdle(data) {
    const tiers = [/^idle$/i, /^idle[_\- ]?\d*$/i, /^(wait|stand)$/i, /^(idle|wait|stand)[_\- ]?\w*$/i, /idle|wait|stand/i];
    for (const re of tiers) {
        const m = data.animations.filter(a => re.test(a.name));
        if (m.length) { const best = m.reduce((x, y) => y.name.length < x.name.length ? y : x); return best.name; }
    }
    return data.animations[0] ? data.animations[0].name : null;
}

// ---- 相机 / 适配 ----
// 按旧版(pixi)行为复刻: 无自动适配(旧版只 position.set(中心)+scale=1.0)。
// 模型以原生 1:1(1 世界单位 = 1 物理像素)显示, 骨架原点(0,0)置于屏幕中心。
// cam.zoom = F/zoomF, 其中 F = max(base.h*1.15/h, base.w*1.15/w)。
// 令 base.h = h/1.15、base.w = w/1.15 → F = 1 → cam.zoom = 1/zoomF (zoomF=100% 时 1:1)。
// base.x/y = 0 → 相机位于世界原点 → 骨架原点居中(与旧版 position.set(中心) 一致)。
function fit() {
    if (!renderList.length) return;
    const d = Math.min(devicePixelRatio || 1, 2);
    const w = cv.clientWidth * d || 1, h = cv.clientHeight * d || 1;
    base = {x: 0, y: 0, w: w / 1.15, h: h / 1.15};
    const s = INITIAL_SCALE(currentStem);   // 约会/开场动画(illust_dating*/specialillust*): 0.5, 其余 1.0
    zoomF = s; panX = panY = 0;
    // 缩放滑块始终显示 100%(用户要求: 0.5 表示实际大小 50%, 但 UI 保持 100%)
    zoomInput.value = 100;
    getById('zoom-show').innerText = '100%';
}

// ---- 渲染 ----
function renderStep(dt) {
    if (!gl) return;
    const d = Math.min(devicePixelRatio || 1, 2);
    const w = cv.clientWidth * d | 0, h = cv.clientHeight * d | 0;
    if (cv.width !== w || cv.height !== h) {cv.width = w; cv.height = h}
    const hx = colorInput.value, c = [1, 3, 5].map(i => parseInt(hx.substr(i, 2), 16) / 255);
    const tb = getById('bg-transparent').checked;
    gl.viewport(0, 0, w, h);
    gl.clearColor(tb ? 0 : c[0], tb ? 0 : c[1], tb ? 0 : c[2], tb ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!renderList.length) return;

    // 每个叠加层跟随所属骨架，允许同一画布混合多个版本。
    for (const e of renderList) {
        const elapsed = e.autoUpdate ? dt : 0
        if (!exporting) e.state.update(elapsed)
        if (e.wbBase) {
            const b = e.wbBase.state.getCurrent(0)
            const layer = e.state.getCurrent(0)
            if (b && layer) layer.trackTime = b.trackTime
        }
        e.state.apply(e.skel)
        SpineRuntime.updateWorld(e, elapsed * e.state.timeScale)
    }

    // Preserve draw order even when a user appends files from different families.
    let renderer = null
    for (const e of renderList) {
        if (renderer !== e.renderer) {
            renderer?.end()
            renderer = e.renderer
            const cam = renderer.camera
            cam.setViewport(w, h)
            cam.zoom = Math.max(base.h * 1.15 / h, base.w * 1.15 / w) / zoomF
            cam.position.x = base.x + panX
            cam.position.y = base.y + panY
            cam.update()
            renderer.begin()
        }
        renderer.drawSkeleton(e.skel, e.pma)
    }
    renderer?.end()
}

function frame(t) {
    requestAnimationFrame(frame);
    if (exporting) { last = t; return; }
    if (DatingPanel.enabled()) {
        DatingPanel.frame(t, Math.max(0, Math.min((t-last)/1000,.1)))
        last = t
        return
    }
    const dt = Math.min((t - last) / 1000, .1);
    last = t;
    renderStep(dt);
}

// ---- 拖拽 / 缩放(挂 cv, 与旧版 app.view 一致) ----
let isDragging = false, mouseX = 0, mouseY = 0;
cv.addEventListener('pointerdown', (event) => {
    if (event.button === 0) { isDragging = true; mouseX = event.clientX; mouseY = event.clientY; cv.style.cursor = 'grabbing'; }
});
cv.addEventListener('pointermove', (event) => {
    if (isDragging) {
        const d = Math.min(devicePixelRatio || 1, 2);
        const dx = (event.clientX - mouseX), dy = (event.clientY - mouseY);
        // 世界单位 = CSS 像素 * d / zoom; 模型跟随鼠标: 拖右 → 相机 x 减(模型右移), 拖下 → 相机 y 增(模型下移)
        const zoomW = Math.max(base.h * 1.15 / (cv.clientHeight * d || 1), base.w * 1.15 / (cv.clientWidth * d || 1)) / zoomF;
        panX -= dx * d * zoomW;
        panY += dy * d * zoomW;
        mouseX = event.clientX; mouseY = event.clientY;
    }
});
cv.addEventListener('pointerup', () => { isDragging = false; cv.style.cursor = 'grab'; });
cv.addEventListener('pointerout', () => { isDragging = false; cv.style.cursor = 'grab'; });
cv.addEventListener('wheel', (event) => {
    event.preventDefault();
    const factor = event.deltaY > 0 ? 0.95 : 1.05;
    const initial = INITIAL_SCALE(currentStem);
    const nz = Math.min(Math.max(zoomF * factor, 0.1*initial), 5*initial);
    zoomF = nz;
    zoomInput.value = +(nz / initial * 100).toFixed(0);
    getById('zoom-show').innerText = zoomInput.value + '%';
}, {passive: false});

// ---- 回调函数(旧版同名, 供 DOM/operator 引用) ----
function toggleSkin(ev) {
    setSkin(ev.target.value)
    resetSlots()
}

function toggleAnimation(ev) {
    const animations = document.querySelectorAll('input[name="animation"]');
    if (ev.target.checked) {
        track[track.current] = ev.target.value
        animations.forEach(rb => {
            if (rb !== ev.target) rb.checked = false
        });
        playAnimation(track.current, ev.target.value, true)
    } else {
        track[track.current] = null
        clearAnimation(track.current)
    }
}

function openExportWindow() {
    if(loading || exporting || !renderList.length)return
    if(+speedInput.value<=0){alert(tr('请先恢复播放或把速度调到大于 0。','Resume playback or set a speed above zero before exporting.'));return}
    isExporting = true
    preload.openExportWindow(availableAnimations)
}

async function exportAnimation(options) {
    const {format, framerate, animation, output, duration} = options
    const speed = +speedInput.value
    const delta = 1 / framerate
    const frameNumber = Math.max(1, Math.floor(duration / speed / delta))
    const originals=renderList.filter(e=>!e.wbTrack).map(e=>{
        const entry=e.state.getCurrent(0)
        return {e,name:entry?.animation.name,time:entry?.trackTime,loop:entry?.loop}
    })
    try {
        if(!Number.isFinite(frameNumber) || speed<=0) throw Error(tr('请设置有效的播放速度','Choose a valid playback speed.'))
        exporting=true
        await preload.prepareExport(animation)
        preload.sendExportProgress({step:0,frameNumber})
        playAnimation(0,animation,false)
        for(let i=1;i<=6;i++) if(track[i]) playAnimation(i,track[i],true)
        for(let i=0;i<frameNumber;i++){
            for(const e of renderList) e.state.update(i?delta:0)
            renderStep(i?delta:0)
            await preload.saveImage({index:String(i).padStart(5,'0'),data:cv.toDataURL('image/png')})
            preload.sendExportProgress({step:1,frameIndex:i+1})
        }
        preload.sendExportProgress({step:2})
        await preload.executeExport({format,framerate,animation,output})
    } catch(e) {
        await preload.abortExport(e.message)
    } finally {
        exporting=false
        for (const {e,name,time,loop} of originals) {
            if (name && e.data.findAnimation(name)) e.state.setAnimation(0,name,loop).trackTime=time
            else e.state.clearTrack(0)
        }
    }
}

function reload() {
    if(exporting || loading)return
    DatingPanel.close()
    DatingPanel.loaded([])
    for(const tex of glTextures.splice(0))tex.dispose()
    currentStem=''
    getById('spine-version').textContent=''
    currentSkin=null
    track={current:0}
    for(let i=0;i<=6;i++) { trackAlpha[i]=1; trackBlend[i]=undefined }
    syncTrackCtrl()
    resetZoom()
    resetSpeed()
    exporting = false
    renderList.length = 0
    skinList.innerHTML = ''
    slotList.innerHTML = ''
    animationList.innerHTML = ''
    availableAnimations = []
    slots = []
    getById('animation-track0').click()
}

// ---- 启动 ----
document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(frame));

// ---- app 兼容对象(供 listener.js / operator.js) ----
const app = {
    view: cv,
    stage: {children: renderList, removeChildren: () => {renderList.length = 0}},
    renderer: {
        get width() { return cv.width }, get height() { return cv.height },
        backgroundColor: 0, backgroundAlpha: 1,
        texture: {managedTextures: glTextures}
    }
};
