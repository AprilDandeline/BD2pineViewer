"""The unit of management is the immediate subfolder, including every variant below it."""
import os,json,threading,time,re,hashlib,sys,shutil,collections
from pathlib import Path
import indexer as ix
from urllib.parse import quote

ASSETS=Path(__file__).resolve().parent/'web'
HOME=Path(sys.executable if getattr(sys,'frozen',False) else __file__).resolve().parent
DATA=Path(os.environ.get('BD2_LITE_DATA',HOME/'Data')).resolve()
DATA.mkdir(exist_ok=True,parents=True)
from characters import Catalog
def read(f,default):
    try:return json.loads(f.read_text('utf-8-sig'))
    except FileNotFoundError:return default
def write(f,j):
    t=f.with_suffix('.writing')
    t.write_text(json.dumps(j,ensure_ascii=False,indent=1),'utf8')
    t.replace(f)
def token(f):
    st=f.stat()
    return hashlib.sha256(str((st.st_dev,st.st_ino or str(f),getattr(st,'st_birthtime_ns',st.st_ctime_ns))).encode()).hexdigest()[:20]
def stable(p):
    if ix._linked(p.lstat()):raise ValueError('已跳过链接')
    return p
def initial():
    # Import metadata once from an adjacent 1.5.0. Never share the old database or locks.
    parent=HOME.parent/'BD2pineViewer-1.5.0-Lite/Data'
    if DATA==HOME/'Data' and parent.resolve()!=DATA:
        try:prev=read(parent/'library.json',None)
        except (OSError,ValueError):prev=None
        if isinstance(prev,dict) and prev.get('root'):
            for kind,section in (('picture','kv'),('sound','voice')):
                for item in (prev.get(section) or {}).values():
                    if not isinstance(item,str) or not re.fullmatch(kind+r'/[a-f0-9]{24}\.[a-z0-9]{3,4}',item):continue
                    try:
                        src=parent/item;dst=DATA/item
                        if src.is_file() and src.resolve().is_relative_to(parent.resolve()) and not dst.exists():
                            dst.parent.mkdir(exist_ok=True);shutil.copyfile(src,dst)
                    except OSError:pass
            return prev
    for p in (HOME,HOME.parent/'BD2pineViewer-1.4.7'):
        try:v=read(p/'spine_viewer_settings.json',{})
        except (OSError,ValueError):continue
        if v.get('mods_folder') and Path(v['mods_folder']).is_dir():
            return dict(root=v['mods_folder'],sort='time' if v.get('sort_mode')=='Modified Time' else 'name',whitelist=[Path(x).name for x in v.get('switch_whitelist',[])])
    return {}
def model_marker(f):
    for suffix in ('.modfile','.mod'):
        marker=f.with_suffix(suffix)
        try:
            if not stable(marker).is_file() or marker.stat().st_size>1048576:continue
            x=read(marker,{}).get('interactions')
            if isinstance(x,dict) and isinstance(x.get('points'),list) and x['points']:
                return {**{k:x[k][:n] if isinstance(x.get(k),list) else [] for k,n in (('tools',32),('groups',64),('points',2048))},'marker':marker.name}
        except (ValueError,OSError,AttributeError):pass

def manifest(f,available):
    m=re.fullmatch(r'illust_dating(\d+)(?:_([a-z0-9_-]+))?\.(skel|json)',f.name,re.I)
    if not m:return None
    def result(base,author,spec,middle=None):
        return dict(base=available[base],author=available[author],spec=spec,middle=available[middle] if middle else None)
    own=model_marker(f)
    d=f.parent
    if m[1]=='23':
        paths=[d.parent/a/('illust_dating23_'+b+'.skel') for a,b in [('stage1_clothed','1'),('stage2_clothed','2'),('stage3_nude','nude')]]
        if f in paths and all(p in available for p in paths):
            x,y=model_marker(paths[0]),model_marker(paths[2])
            if x and y and any(g.get('name')=='stage3_nude' for g in y['groups']):
                return result(paths[0],paths[2],dict(marker='ModTool · 23',groups=x['groups']+y['groups'],points=x['points']+y['points']),paths[1])
    if m[2] in (None,'2'):
        ab='a' if m[2] is None else 'b'
        other='b' if ab=='a' else 'a'
        roots=[d]
        if re.match(ab+r'[_ -]',d.name,re.I):
            sib={p.parent for p in available if p.parent.parent==d.parent and re.match(other+r'[_ -]',p.parent.name,re.I)}
            if len(sib)==1:roots+=list(sib)
        for dr in roots:
            for ext in ['.skel','.json']:
                pair=dr/('illust_dating'+m[1]+('_2' if ab=='a' else '')+ext)
                if pair not in available:continue
                a,b=(f,pair) if ab=='a' else (pair,f)
                spec=model_marker(b)
                if spec and spec['groups'] and any(isinstance(p.get('group'),int) and isinstance((p.get('click') or {}).get('next'),str) for p in spec['points']):
                    return result(a,b,spec)
    return result(f,f,own) if own else None

class Library:
    def __init__(self,root=None):
        self.catalog=Catalog(HOME)
        self.prefs=read(DATA/'library.json',None)
        new=self.prefs is None
        if new:self.prefs=initial()
        if self.prefs.get('lang') not in ('en','zh'):
            try:
                lang=(HOME.parent/'BD2pineViewer-1.4.7/SpineViewer-anosu/ui-language.txt').read_text('utf-8-sig').strip()
            except (ValueError,OSError):lang='zh'
            self.prefs['lang']='en' if lang=='en' else 'zh'
        if new and self.prefs.get('root') and not root:self.save()
        if root:self.prefs['root']=str(root)
        for k in ['notes','stars','recent','voice','kv','tags']:
            self.prefs.setdefault(k,{})
        self.index={};self.snapshot=[];self.state={'busy':False,'phase':'等待选择目录','revision':0}
        self.lock=threading.RLock()
        self.temporary={};self.selection={}
        self.refresh()
    def save(self):
        write(DATA/'library.json',self.prefs)
    def settings(self):
        with self.lock:return {k:(dict(self.prefs[k]) if isinstance(self.prefs.get(k),dict) else self.prefs.get(k)) for k in ['sort','lang','stars','recent','notes','tags','voice','kv','whitelist','root']}
    def prefs_update(self,b):
        k=b['key'];id=b.get('id','');v=b.get('value')
        with self.lock:
            if k in ('sort','lang') and v in ('name','time','recent','zh','en'):self.prefs[k]=v
            elif k in ('notes','stars','tags','voice','kv','recent') and isinstance(id,str) and len(id)<1500:
                if k=='recent':v=int(time.time()*1000)
                if v:self.prefs[k][id]=v
                else:self.prefs[k].pop(id,None)
            else:raise ValueError('无效选项')
            self.save()
        return True
    def build(self,folder,files,errors):
        catalog=self.catalog
        allfiles={e.path.relative_to(folder).as_posix():e for e in files}
        issues=[]
        models,skeletons,atlases,pages=ix._models(allfiles,catalog,issues)
        marks=[f for f in allfiles if Path(f).suffix.lower() in ix._MARKERS]
        images=[f for f in allfiles if Path(f).suffix.lower() in ix._IMAGES]
        kind=ix.classify_folder(folder.name,marks,skeletons,images,catalog.lookup_text)
        prefer={'character':'char','skill':'cutscene','npc':'npc','dating':'illust_dating'}.get(kind,'')
        models.sort(key=lambda m:(not m['name'].lower().startswith(prefer),m['name'].lower(),not m['skeleton'].endswith('.skel')))
        names=list(dict.fromkeys([m['name'] for m in models]+[Path(x).stem for x in marks+skeletons]))
        label=catalog.label(names)
        cid=next((k for n in names if (k:=catalog.lookup(n)) and k in catalog.data['db']),None)
        if kind in ['npc','art','other']:cid=None
        found=re.search(r'(?:^|[\s_\-\[])(Jorya|yuk11sh1d4|Na0h|AnExtra|MrPhaps|HCoel|Felix)(?=$|[\s_\-\]])|\bby\s+([a-z0-9_]{2,25})',folder.name,re.I)
        uid=token(folder)
        markers=[dict(path=f,on=f.lower().endswith('.modfile')) for f in marks]
        public=dict(id=uid,name=folder.name,category=kind,cid=cid or '',label=label,models=[m['skeleton'] for m in models],markers=markers,
                    issues=issues,images=images if not models else [],matches=[],conflicts=[],names=' '.join(names),
                    author=(found[1] or found[2]) if found else '',size=sum(e.info.st_size for e in files),
                    mtime=folder.stat().st_mtime_ns//1000000)
        audio=[x for x in allfiles if Path(x).suffix.lower() in ('.wav','.ogg','.m4a','.mp3')]
        allowed={x.casefold():e.path for x,e in allfiles.items() if x in skeletons+atlases or x in images or x in audio}
        for m in models:
            allowed[Path(m['skeleton']).with_suffix('.atlas').as_posix().lower()]=allfiles[m['atlas']].path
        public['audio']=audio
        available={folder/m['skeleton']:'media/'+uid+'/'+quote(m['skeleton']) for m in models}
        return dict(pub=public,path=folder,files=allfiles,images=images,pages=pages,models=models,atlases=atlases,
                    skeletons=skeletons,allowed=allowed,available=available,partial=any(str(folder) in x for x in errors))
    def update(self,**kw):
        self.state={**self.state,**kw}
    def refresh(self,verify=False):
        with self.lock:
            if self.state['busy']:return False
            self.catalog.reload()
            path=self.prefs.get('root') or ''
            if not path or not Path(path).is_dir():
                self.index={};self.snapshot=[]
                self.update(busy=False,phase='请选择 Mod 目录',done=0,total=0,revision=self.state['revision']+1);return False
            self.update(busy=True,phase='扫描文件夹',done=0,total=0,error='')
            threading.Thread(target=self.scan,args=(Path(path).resolve(),verify),daemon=True).start()
            return True
    def scan(self,root,verify):
        try:
            groups={};index={};errors=[];seen=collections.defaultdict(list)
            for folder in sorted(root.iterdir(),key=lambda x:x.name.casefold()):
                if folder.name.startswith('.') or not folder.is_dir() or ix._linked(folder.lstat()) or folder.resolve()==DATA:continue
                files=[f for items in ix._enumerate(folder,errors).values() for f in items]
                entry=self.build(folder,files,errors)
                p=entry['pub'];index[p['id']]=entry;groups[folder]=files
                for m in p['markers']:
                    if m['on']:seen[Path(m['path']).name.casefold()].append(p)
            for name,rs in seen.items():
                if len({r['id'] for r in rs})>1:
                    for r in rs:r['conflicts'].append(name)
            rows=[e['pub'] for e in index.values()]
            with self.lock:
                self.index=index;self.snapshot=rows
                self.update(phase='后台校验',done=0,total=len(index),revision=self.state['revision']+1)
            def progress(done,total,n):
                if done%8==0 or done==total:self.update(done=done)
            ix._hash_files(groups,DATA,errors,progress,verify)
            entries=[]
            for e in index.values():
                h=ix._digests(e['files'],e['models'],e['skeletons'],e['atlases'],e['images'],e['pages'],e['partial'])
                e['hashes']=h
                entries.append(dict(id=e['pub']['id'],models=e['models'],hashes=h,matches=[]))
            ix._link(entries)
            with self.lock:
                for x in entries:
                    p=index[x['id']]['pub'];p.update(matches=x['matches'],digest=x['hashes']['full'])
                    if not p['digest']:p['issues'].append('文件正在变化或未读完，未参与比较')
                self.update(phase='校验完成',done=len(rows),busy=False,error=' / '.join(errors[:2]),revision=self.state['revision']+1)
        except Exception as ex:
            self.update(busy=False,phase='扫描中断',error=str(ex),revision=self.state['revision']+1)
    def resource(self,id,rel):
        e=self.index.get(id) or self.temporary.get(id)
        if not e:raise ValueError('资源未索引')
        p=e['allowed'].get(rel.casefold())
        if not p or not p.resolve().is_relative_to(e['path']):raise FileNotFoundError('找不到该资源')
        return stable(p)
    def modify(self,b):
        with self.lock:
            if self.state['busy'] and self.state['phase']!='后台校验':raise ValueError('正在更新目录，请稍后重试')
            e=self.index[b['id']];folder=stable(e['path'])
            if token(folder)!=b['id'] or folder.parent!=Path(self.prefs['root']).resolve():raise ValueError('目录已变化，请刷新')
            if b['op']=='rename':
                name=b['name'].strip()
                if not name or name.startswith('.') or re.search(r'[<>:"/\\|?*\x00-\x1f]',name) or name.endswith((' ','.')) or os.path.isreserved(name):raise ValueError('文件夹名称无效')
                dst=folder.with_name(name)
                if dst.exists():raise ValueError('名称已存在')
                folder.rename(dst)
                if folder.name in (self.prefs.get('whitelist') or []):
                    self.prefs['whitelist']=[name if x==folder.name else x for x in self.prefs['whitelist']]
                    self.save()
            else:
                ops=[]
                for m in e['pub']['markers']:
                    rel=m['path'];on=b['states'].get(rel,m['on'])
                    if m['on']==on:continue
                    src=stable(folder/rel)
                    if not src.resolve().is_relative_to(folder) or not src.is_file():raise ValueError('标记已变化')
                    dst=src.with_suffix('.modfile' if on else '.mod')
                    if dst.exists():raise ValueError('存在同名标记，未覆盖')
                    ops.append((src,dst))
                moved=[]
                try:
                    for a,z in ops:a.rename(z);moved.append((a,z))
                except OSError:
                    for a,z in reversed(moved):z.rename(a)
                    raise
            if self.state['busy']:
                self.update(phase='准备刷新')
                def after():
                    while self.state['busy']:time.sleep(.12)
                    self.refresh()
                threading.Thread(target=after,daemon=True).start()
            else:self.refresh()
            return True


