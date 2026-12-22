let progress = getById('export-progress')
let progressShow = getById('progress-show')
let exportAnimationList = getById('export-animation')
let frameNumber = 0
let availableAnimations = [];

const getDurationByAnimationName = (name) => {
    for (const a of availableAnimations) {
        if (a.name === name) {
            return +a.duration
        }
    }
    return 0
}

const getExportOptions = () => {
    const format = getById('export-format').value
    let framerate = +getById('export-framerate').value
    const animation = exportAnimationList.value
    const output = getById('export-path').value
    const duration = getDurationByAnimationName(animation)
    if (!duration || !output) {
        alert(tr('请选择动画和输出目录。','Choose an animation and an output folder.'))
        return
    }
    if (Number.isNaN(framerate) || framerate < 1 || framerate > 60) {
        framerate = format === 'MP4' ? 30 : 20
    }
    preload.sendExportOptions({format, framerate, animation, output, duration})
    getById('export-button').disabled = true
    getById('hide-export-box-button').disabled = true
    progress.value = '0'
}

const selectExportPath = async () => {
    getById('export-path').value = await preload.selectExportPath()
}

const fillExportAnimations = (animations) => {
    availableAnimations = animations
    exportAnimationList.innerHTML = ''
    if (animations.some(a=>a.duration>0)) {
        animations.forEach(a => {
            if (a.duration > 0) {
                const option = createTag('option')
                option.value = option.innerText = a.name
                exportAnimationList.append(option)
            }
        })
    } else {
        const option = createTag('option')
        option.value = ''
        option.dataset.en='No animation';option.dataset.zh='无可用动画';option.innerText=tr('无可用动画','No animation')
        exportAnimationList.append(option)
    }
}


// 监听接收可导出的动画
preload.onReceiveExportAnimations((animations) => {
    progressShow.dataset.state='';progressShow.innerText = '0/0'
    progress.value = '0'
    fillExportAnimations(animations)
})

// 监听导出完成
preload.onExportComplete((error) => {
    getById('export-button').disabled = false
    getById('hide-export-box-button').disabled = false
    progress.value = progress.getAttribute('max')
    progressShow.dataset.state = error?'failed':'done'
    statusText()
    if(error){
        console.error(error)
        alert(tr('导出失败，请检查输出目录、文件占用和 FFmpeg。','Export failed. Check the output folder, file access and FFmpeg.'))
    }
})

preload.onSetExportProgress((data) => {
    switch (data.step) {
        case 0:
            progressShow.dataset.state="";frameNumber = data.frameNumber
            progress.setAttribute('max', `${data.frameNumber + 1}`)
            progressShow.innerText = `0/${data.frameNumber}`
            break
        case 1:
            progress.value = `${data.frameIndex}`
            progressShow.innerText = `${data.frameIndex}/${frameNumber}`
            break
        case 2:
            progressShow.dataset.state='exporting';statusText()
            break
    }
})
function statusText(){
    const state=progressShow.dataset.state
    if(state==='failed')progressShow.innerText=tr('导出失败','Export failed')
    if(state==='done')progressShow.innerText=tr('已完成','Finished')
    if(state==='exporting')progressShow.innerText=tr('正在导出…','Exporting…')
}
document.addEventListener('ui-language',statusText)
