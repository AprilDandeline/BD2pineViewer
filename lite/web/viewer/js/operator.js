// spine操作函数 — 适配 spine-webgl 4.1 / 4.2 (缩放用相机 zoomF, 拖拽用 panX/panY)
const setZoom = (scale) => {
    zoomF = scale * INITIAL_SCALE(currentStem)
}

const resetZoom = () => {
    zoomF = INITIAL_SCALE(currentStem)
    zoomInput.value = 100
    getById('zoom-show').innerText = '100%'
}

const setSpeed = (speed) => {
    renderList.forEach(a => {
        a.state.timeScale = speed
    })
}

const resetSpeed = () => {
    currentSpeed = 1
    setSpeed(1)
    speedInput.value = 1
    getById('speed-show').innerText = '1.00x'
}


const setMix = (mix) => {
    renderList.forEach(a => {
        a.state.data.defaultMix = mix
    })
}

const resetMix = () => {
    setMix(0)
    mixInput.value = 0
    getById('default-mix-show').innerText = '0.0s'
}

const setAlphaMode = (mode) => {
    // spine-webgl 内部处理 blend; 此接口保留为空(渲染正确性由 runtime 保证)
}

const setSkin = (skin) => {
    currentSkin = skin
    renderList.forEach(a => {
        if (a.skel.data.skins.some(s => s.name === skin)) {
            a.skel.setSkinByName(skin)
            a.skel.setSlotsToSetupPose()
        }
    })
}

const resetPosition = () => {
    fit()
}

// ============================================================
// 真叠加：每个叠加层 = 一个独立骨架实例（共享 skeletonData）。
// 不再用同一骨架的多 track（那会让 AttachmentTimeline 互相替换贴图 → 缺失）。
// 渲染器 renderStep 顺序 drawSkeleton 每个 renderList 条目 + 透明背景，
// 天然就是"多层透明叠加"。track 0 = 基础骨架，track 1~6 = 各自独立实例。
// ============================================================
const trackAlpha = {}   // {1:1, 2:1, ...} 每层透明度
const trackBlend = {}   // 保留字段（独立实例不再需要 mixBlend，占位兼容）

const getTrackAlpha = (t) => (typeof trackAlpha[t] === 'number' ? trackAlpha[t] : 1)
const getTrackBlend = (t) => (trackBlend[t] || (t === 0 ? 'first' : 'add'))

// 查找某条 track 对应的独立实例（renderList 里标了 wbTrack 的条目）
const findTrackEntry = (t) => {
    if (Number(t) === 0) return renderList[0] || null
    for (const e of renderList) if (e.wbTrack === t) return e
    return null
}

const playAnimation = (track, animation, loop) => {
    // A multi-file drop may contain animations exclusive to a different runtime.
    const base = renderList.find(e => !e.wbTrack && e.data.findAnimation(animation))
    if (!base) return
    if (track === 0) {
        for (const e of renderList) {
            if (e.wbTrack || !e.data.findAnimation(animation)) continue
            e.state.timeScale = +speedInput.value
            e.state.setAnimation(0, animation, loop)
        }
        return
    }
    // 叠加层：为这条 track 创建/复用一个独立骨架实例
    let e = findTrackEntry(track)
    if (e && e.wbBase !== base) {
        clearAnimation(track)
        e = null
    }
    if (!e) {
        // 用同一个 skeletonData 新建实例（贴图完整，独立姿态）
        const state = SpineRuntime.newState(base.lib, base.data)
        const skel = new base.lib.Skeleton(base.data)
        const entry = makeEntry({lib:base.lib, version:base.version, family:base.family,
            data:base.data, renderer:base.renderer, pma:base.pma, skel, state})
        entry.wbTrack = track
        entry.wbBase = base
        // 继承当前皮肤
        try {
            const bs = base.skel.skin
            if (bs && bs.name) entry.skel.setSkinByName(bs.name)
        } catch (err) { }
        renderList.push(entry)
        e = entry
    }
    e.state.timeScale = +speedInput.value
    e.state.data.defaultMix = +mixInput.value
    const entry2 = e.state.setAnimation(0, animation, loop)
    // 对齐开始时点：让叠加层的 trackTime 跟基础层 track 0 一致（同时开始）
    try {
        const baseEntry = base.state.getCurrent(0)
        if (baseEntry && entry2) entry2.trackTime = baseEntry.trackTime
    } catch (err) { }
    // 用骨架整体透明度做层透明（真正的透明叠加）
    e.skel.color.a = getTrackAlpha(track)
}

// 设置某层透明度：作用于该层独立实例的 skel.color.a
const setTrackAlpha = (t, alpha) => {
    trackAlpha[t] = alpha
    const e = findTrackEntry(t)
    if (e) e.skel.color.a = alpha
}

// 混合模式对独立实例无意义（保留接口，避免报错）
const setTrackBlend = (t, mode) => { trackBlend[t] = mode }
const refreshTrackEntry = (t) => {
    const e = findTrackEntry(t)
    if (e) e.skel.color.a = getTrackAlpha(t)
}

// 清除某层：移除该 track 的独立实例（回到透明背景的下层）
const clearAnimation = (trackIndex) => {
    if (trackIndex === 0) {
        renderList.forEach(a => a.state.setEmptyAnimation(0, 0))
        return
    }
    for (let i = renderList.length - 1; i >= 0; i--) {
        if (renderList[i].wbTrack === trackIndex) {
            renderList.splice(i, 1)
        }
    }
}

// 刷新：重新加载当前文件，回到"单动画 + track 0"的干净状态。
// 作用：用了多轨道叠加预设后，想回到单一动画查看时，不必重新拖入文件。
const refreshCurrentFile = () => {
    if (isExporting) return
    // 1) 重置多轨叠加状态（清掉所有叠加实例与记录）
    for (let t = 6; t >= 0; t--) {
        if (t > 0 && typeof clearAnimation === 'function') clearAnimation(t)
        if (track) track[t] = null
        trackAlpha[t] = 1
        trackBlend[t] = undefined
    }
    // 2) 取消所有动画勾选
    document.querySelectorAll('input[name="animation"]').forEach(a => { a.checked = false })
    // 3) 关闭"叠加追加"开关，否则 loadFiles 走追加分支，UI 与槽位重复
    superposition = false
    const spCb = document.getElementById('superposition')
    if (spCb) spCb.checked = false
    // 4) 清空槽位状态（否则重载后会重复追加，槽位 alpha 错乱）
    slots.length = 0
    slotIndex = 0
    // 5) 轨道单选框回到 track 0，并同步逐轨控制条
    const r0 = document.getElementById('animation-track0')
    if (r0) r0.checked = true
    if (track) track.current = 0
    if (typeof syncTrackCtrl === 'function') syncTrackCtrl()
    // 6) 重新加载当前文件
    if (window.fileUrls && window.fileUrls.length) {
        loadFiles(window.fileUrls)
    } else {
        // 没有记录的文件，回退为打开文件选择框
        if (typeof fileInput !== 'undefined') fileInput.click()
    }
}

const pauseAnimation = () => {
    const speed = speedInput.value
    if (+speed > 0) {
        currentSpeed = +speed
        setSpeed(0)
        speedInput.value = 0
        getById('speed-show').innerText = '0.00x'
    } else {
        currentSpeed = currentSpeed || 1
        setSpeed(currentSpeed)
        speedInput.value = currentSpeed
        getById('speed-show').innerText = currentSpeed.toFixed(2) + 'x'
    }
}

const resetSlots = () => {
    slots.forEach(sd => {
        sd.slot.color.a = sd.slot.data.color.a
        sd.inputTag.value = (sd.slot.data.color.a * 100).toFixed()
        sd.valueTag.innerText = sd.slot.data.color.a.toFixed(2)
    })
}
