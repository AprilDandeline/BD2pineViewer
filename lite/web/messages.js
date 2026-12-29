// Localize service messages, leaving filenames and user-authored strings intact.
const phrases={
 '等待选择目录':'Waiting for folder','请选择 Mod 目录':'Choose a Mods folder','扫描文件夹':'Scanning folders','后台校验':'Checking files','准备刷新':'Refreshing','校验完成':'Scan complete','扫描中断':'Scan interrupted',
 '找不到 FFmpeg。请将 ffmpeg.exe 放入 Tools 子目录。':'Place ffmpeg.exe in the Tools folder.','导出参数无效':'Invalid export settings','编码失败 ':'Encoding failed · ','不支持的资源':'Unsupported file type','文件过大':'File too large','骨架或配套图集不完整。':'Skeleton or atlas missing.','ZIP 超过 2 GiB 或 5000 项':'ZIP exceeds 2 GiB or 5,000 files','ZIP 中存在不支持的路径':'Unsupported ZIP path','压缩包包含不受支持的文件 ':'Unsupported file in archive · ','请等待当前扫描完成':'Wait for the current scan to finish.','请选择具体的 Mod 目录':'Choose a specific Mods folder.','请等待扫描完成再更换目录':'Wait for the scan before switching folders.','请待校验完成后再比较':'Wait for the scan before comparing.','FFmpeg 不可用':'FFmpeg unavailable','未知操作':'Unknown action','数据过大':'File too large','请求无效':'Invalid request',
 '已跳过链接':'Link skipped','无效选项':'Invalid option','资源未索引':'Resource not indexed','找不到该资源':'Resource not found','正在更新目录，请稍后重试':'Updating folders. Please retry shortly.','目录已变化，请刷新':'Folder changed. Refresh the library.','文件夹名称无效':'Invalid folder name','名称已存在':'Name already taken','标记已变化':'Marker has changed','存在同名标记，未覆盖':'Marker exists. No file was overwritten.',
 '扫描时文件已变化，请刷新重试：':'Changed during scan · ','已跳过链接：':'Skipped link · ','图集文件过大：':'Atlas too large · ','图集无法识别：':'Unrecognized atlas · ','缺少同名图集：':'Missing matching atlas · ','文件正在变化或未读完，未参与比较':'File changed or was incomplete. Excluded from comparisons.'
}
export function message(s){
 if(!s)return s
 if(Object.hasOwn(phrases,s))return phrases[s]
 for(const k of Object.keys(phrases))if(k.endsWith('：')||k.endsWith(' '))if(s.startsWith(k))return phrases[k]+s.slice(k.length)
 return s.replace(' 缺少贴图 ',' · Missing texture · ')
}
