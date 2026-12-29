"""Folder index for Viewer. A/B parts remain members of a single Mod.
The comparison categories follow BD2 Studio. All discovery uses the Viewer's
own folder boundary and resolves atlas pages against that folder's inventory.
"""
import hashlib,json,os,re,sqlite3,stat
from collections import Counter,defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path

_IMAGES={'.webp','.jpeg','.jpg','.png','.gif'}
_MARKERS={'.modfile','.mod'}
THUMBNAIL=re.compile(r'^(封面|预览|thumb|cover|screenshot|preview|temp_\d+)',re.I)

def _linked(info):
    return bool(stat.S_ISLNK(info.st_mode) or getattr(info,'st_file_attributes',0)&0x400)

@dataclass(slots=True)
class Resource:
    path:Path
    info:os.stat_result
    digest:str=''
    def stamp(self):
        stat=self.info
        key=stat.st_ino or self.path
        birth=getattr(stat,'st_birthtime_ns',stat.st_ctime_ns)
        return ':'.join(map(str,(stat.st_dev,key,birth,stat.st_size,stat.st_mtime_ns)))
    def hash_content(self):
        with self.path.open('rb') as reader:
            digest=hashlib.file_digest(reader,'sha256').hexdigest()
        after=self.path.lstat()
        if _linked(after) or self.stamp()!=Resource(self.path,after).stamp():
            raise OSError('扫描时文件已变化，请刷新重试：'+self.path.name)
        return digest

def _enumerate(root,errors):
    result={}
    def failed(ex):errors.append(str(ex))
    for current,dirs,names in os.walk(root,topdown=True,onerror=failed,followlinks=False):
        here=Path(current)
        result[here]=members=[]
        for name in list(dirs):
            p=here/name
            try:
                if not _linked(p.lstat()):continue
                failed('已跳过链接：'+str(p))
            except OSError as ex:failed(ex)
            dirs.remove(name)
        dirs.sort(key=str.casefold)
        for filename in sorted(names,key=str.casefold):
            p=here/filename
            try:info=p.lstat()
            except OSError as ex:
                failed(ex)
                continue
            if _linked(info):failed('已跳过链接：'+str(p))
            elif stat.S_ISREG(info.st_mode):members.append(Resource(p,info))
    return result

def _hash_files(groups,cache_dir,errors,progress,verify):
    # Keep the 1.5.0 SQLite cache format, but bound in-flight reads by batches
    # of folders, including when single candidates are being compared.
    with closing(sqlite3.connect(Path(cache_dir)/'fingerprints.sqlite3',timeout=30)) as db:
        db.execute('CREATE TABLE IF NOT EXISTS sha256(k TEXT PRIMARY KEY,h TEXT NOT NULL)')
        hits={} if verify else dict(db.execute('SELECT k,h FROM sha256'))
        folders=list(groups)
        with ThreadPoolExecutor(max_workers=3) as pool:
            for pos in range(0,len(folders),32):
                batch=folders[pos:pos+32]
                queued={}
                for folder in batch:
                    for member in groups[folder]:
                        key=member.stamp()
                        if key not in hits and key not in queued:
                            queued[key]=pool.submit(member.hash_content)
                writes=[]
                for key,future in queued.items():
                    try:
                        hits[key]=future.result()
                        writes.append((key,hits[key]))
                    except OSError as ex:errors.append(str(ex))
                if writes:
                    with db:db.executemany('REPLACE INTO sha256(k,h) VALUES (?,?)',writes)
                for folder in batch:
                    for member in groups[folder]:member.digest=hits.get(member.stamp(),'')
                if progress:progress(pos+len(batch),len(folders),batch[-1].name)

def _models(files,catalog,errors):
    by_name={name.casefold():name for name in files}
    atlas_pages={};bones=[];models=[];textures=set()
    for rel,obj in files.items():
        ext=obj.path.suffix.casefold()
        try:
            if ext=='.skel':bones.append(rel)
            if ext=='.json':
                with obj.path.open('rb') as f:prefix=f.read(65536)
                if re.search(rb'"bones"\s*:\s*\[',prefix):
                    bones.append(rel)
                elif len(prefix)==65536:
                    try:content=json.loads(obj.path.read_bytes())
                    except (UnicodeError,ValueError):continue
                    if isinstance(content,dict) and isinstance(content.get('bones'),list):bones.append(rel)
            if not rel.lower().endswith(('.atlas','.atlas.txt')):continue
            pages=atlas_pages[rel]=[]
            if obj.info.st_size>16777216:
                errors.append('图集文件过大：'+rel)
                continue
            at_start=True
            with obj.path.open(encoding='utf-8-sig',errors='replace') as reader:
                for line in reader:
                    clean=line.strip()
                    if not clean:
                        at_start=True
                    elif at_start:
                        at_start=False
                        if ':' in clean:continue
                        ref=Path(clean.replace('\\','/'))
                        page=by_name.get((Path(rel).parent/ref).as_posix().casefold())
                        if not page or ref.suffix.lower() not in _IMAGES:
                            errors.append(rel+' 缺少贴图 '+clean)
                            pages.append(None)
                        else:
                            pages.append(page);textures.add(page)
            if not pages:errors.append('图集无法识别：'+rel)
        except OSError as ex:errors.append(str(ex))
    available={x.lower():x for x in atlas_pages}
    for bone in bones:
        base=bone.rsplit('.',1)[0]
        possible=[(prefix+end).lower() for prefix in (base,bone) for end in ('.atlas','.atlas.txt')]
        chosen=next((available[a] for a in possible if a in available),None)
        if not chosen and len(atlas_pages)==1 and len(bones)==1:
            chosen=next(iter(atlas_pages))
        if not chosen:errors.append('缺少同名图集：'+bone)
        elif atlas_pages[chosen] and all(atlas_pages[chosen]):
            models.append(dict(name=Path(base).name,skeleton=bone,atlas=chosen,pages=atlas_pages[chosen]))
    return models,bones,list(atlas_pages),textures

def signature(data):
    raw=json.dumps(data,sort_keys=True,ensure_ascii=True,separators=(',',':'))
    return hashlib.sha256(raw.encode('ascii')).hexdigest()

def _digests(files,models,skeletons,atlases,images,pages,incomplete):
    if not files or incomplete or any(not r.digest for r in files.values()):return {'full':''}
    def content(name):return files[name].digest
    def group(paths):return sorted(map(content,paths))
    # File names affect a whole package. A core match ignores folder names and
    # keeps counts, bindings and page sequence so a swapped atlas is distinct.
    pictures=[n for n in images if n in pages or not THUMBNAIL.match(Path(n).name)]
    if not pictures and not skeletons:pictures=images
    shared=[]
    for m in models:
        bound=[content(m['skeleton']),content(m['atlas']),list(map(content,m['pages']))]
        shared.append(signature(bound))
    result={'full':signature({n:f.digest for n,f in files.items()})}
    if skeletons:result['skeleton']=signature(group(skeletons))
    if pictures:result['texture']=signature(group(pictures))
    if skeletons or pictures:
        result['assets']=signature([group(skeletons),group(atlases),group(pictures),sorted(shared)])
    result['shared']=sorted(set(shared))
    return result

def keys(entry):
    h=entry['hashes']
    for kind,field in (('exact','full'),('assets','assets'),('partial','shared'),('skeleton','skeleton'),('texture','texture')):
        part=h.get(field)
        if part:
            for key in (part if isinstance(part,list) else [part]):yield (kind,key)

def relation(a,b):
    target=set(keys(b))
    return next((pair[0] for pair in keys(a) if pair in target),'')

def _link(mods):
    # Build one inverted index; emit each unordered pair at the highest level only.
    ix=defaultdict(list)
    for i,item in enumerate(mods):
        for key in keys(item):ix[key].append(i)
    for i,item in enumerate(mods):
        peers={}
        for key in keys(item):
            for other in ix[key]:
                if other!=i:peers.setdefault(other,key[0])
        item['matches']=[dict(id=mods[j]['id'],kind=level) for j,level in peers.items()]



def folder_hint(name):
    name = name.casefold()
    if "约会" in name or re.search(r"dating|(?:^|[^a-z])date(?:[^a-z]|$)", name):
        return "dating"
    if "npc" in name:
        return "npc"
    if "技能" in name or re.search(r"cutscene|(?:^|[^a-z])skills?(?![a-z])", name):
        return "skill"
    if re.search(r"插画|插圖|插图|剧情立绘|开场动画|illust|storypack", name):
        return "art"
    if re.search(r"角色|立绘|(?:^|[^a-z])char(?:acter)?s?(?![a-z])", name):
        return "character"
    return "other"


def classify_folder(name, markers, skeletons, images, character_map):
    """Use the Mod's targets before falling back to its assets and folder name."""
    hint = folder_hint(name)

    def classify_stem(stem):
        if re.match(r"illust_dating|dating(?:\d|_|$)", stem):
            return "dating"
        if stem.startswith("cutscene_") or re.match(r"skill(?:\d|_|$)", stem):
            return "skill"
        if re.match(r"npc(?:\d|_|$)", stem):
            return "npc"
        if stem.startswith("illust_talk"):
            # Some dialogue illustrations are listed as NPCs in the character CSV.
            actor = character_map.get(stem) or character_map.get(re.sub(r"(_[0-9]+|_a)+$", "", stem), "")
            return "npc" if hint == "npc" or "npc" in actor.casefold() else "art"
        if stem.startswith(("illust_", "specialillust", "storypack")) or stem == "intro":
            return "art"
        if re.match(r"char(?:\d|_|$)", stem):
            return "character"
        return None

    # Use both .mod and .modfile, so enabling or disabling a variant never
    # moves its folder. Ignore auxiliary files and count each stem only once.
    for paths in (markers, skeletons, images):
        stems = {os.path.splitext(os.path.basename(p))[0].casefold() for p in paths}
        votes = Counter(kind for stem in stems if (kind := classify_stem(stem)))
        if votes:
            if hint in votes:
                return hint
            # Resolve equal stem counts consistently across filesystems.
            return max(("dating", "npc", "character", "skill", "art"), key=votes.__getitem__)
    return hint


