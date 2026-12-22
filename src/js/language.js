'use strict'
let uiLang=window.uiLanguage.initial
const tr=(zh,en)=>uiLang==='zh'?zh:en
function translatePage(){
  document.documentElement.lang=tr('zh-CN','en')
  for(const el of document.querySelectorAll('[data-en]')){
    if(!el.hasAttribute('data-zh'))el.dataset.zh=el.textContent
    el.textContent=tr(el.dataset.zh,el.dataset.en)
  }
  for(const el of document.querySelectorAll('[data-hint]')){
    if(!el.dataset.hintZh)el.dataset.hintZh=el.title
    el.title=tr(el.dataset.hintZh,el.dataset.hint)
  }
  for(const el of document.querySelectorAll('[data-aria]')){
    if(!el.dataset.ariaZh)el.dataset.ariaZh=el.getAttribute('aria-label')
    el.setAttribute('aria-label',tr(el.dataset.ariaZh,el.dataset.aria))
  }
  const select=document.getElementById('language')
  if(select)select.value=uiLang
  document.dispatchEvent(new Event('ui-language'))
}
function uiError(err) {
  const text=String(err?.message||err)
  const file=text.split(/[\\/]/).pop().replace(/['"]$/,'')
  if(/ENOENT|not found/i.test(text))return tr('找不到文件，请检查图集和贴图。','File not found. Check the atlas and textures.')+(file!==text?' '+file:'')
  if(/permission|EACCES|EPERM/i.test(text))return tr('没有访问权限，请检查文件夹权限。','Access denied. Check the folder permissions.')
  if(/texture|region|贴图/i.test(text))return tr('贴图缺失或无法读取，请检查图集。','Missing or unreadable texture. Check the atlas.')
  if(/WebGL/i.test(text))return tr('WebGL 不可用，请检查显卡驱动。','WebGL unavailable. Check the graphics driver.')
  if(/JSON|Unexpected token/i.test(text))return tr('JSON 格式无效，请检查骨架文件。','Invalid JSON. Check the skeleton file.')
  return tr('请检查文件是否完整，骨架版本是否兼容。','Check file integrity and skeleton version compatibility.')
}
document.addEventListener('DOMContentLoaded',()=>{
  const select=document.getElementById('language')
  if(select)select.onchange=async()=>{
    if(!await window.uiLanguage.choose(select.value)){
      select.value=uiLang
      alert(tr('语言设置保存失败，请检查目录写入权限。','Could not save language. Check folder permissions.'))
    }
  }
  translatePage()
})
window.uiLanguage.changed(code=>{
  uiLang=code
  if(document.readyState!=='loading')translatePage()
})
