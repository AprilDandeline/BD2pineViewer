import desktop,picker
from characters import CSV_NAME
import sys,os,shutil,subprocess,threading,secrets,json,time,re,base64,tempfile,webbrowser,argparse,io
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote,urlsplit
from library_lite import Library,HOME,ASSETS,DATA,manifest,token,ix,stable,write
TYPES={'.html':'text/html; charset=UTF-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4','.mp3':'audio/mpeg','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.ttf':'font/ttf','.mp4':'video/mp4'}
DIALOG=threading.Lock()
def choose(kind):
    with DIALOG:
        owner=windows.foreground()
        return picker.choose(kind,lib.prefs.get('lang')=='en',owner)
def encoder():
    for path in [HOME/'Tools/ffmpeg.exe',HOME/'ffmpeg.exe',HOME.parent/'BD2pineViewer-1.4.7/SpineViewer-anosu/resources/app/ffmpeg/ffmpeg.exe']:
        if path.is_file():return str(path)
    return shutil.which('ffmpeg')
def encode(d,b):
    exe=encoder()
    if not exe:raise ValueError('找不到 FFmpeg。请将 ffmpeg.exe 放入 Tools 子目录。')
    typ=b['format'];fps=int(b['fps'])
    if typ not in ['gif','apng','mp4'] or not 1<=fps<=120:raise ValueError('导出参数无效')
    cmd=[exe,'-nostdin','-v','error','-framerate',str(fps),'-i',str(d/'%05d.png')]
    if typ=='mp4':cmd+=['-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-c:v','libx264','-pix_fmt','yuv420p','-crf','16']
    elif typ=='apng':cmd+=['-plays','0','-f','apng']
    else:cmd+=['-filter_complex','split[s0][s1];[s0]palettegen=reserve_transparent=1[p];[s1][p]paletteuse','-loop','0']
    file=d/('result.'+typ)
    p=subprocess.run(cmd+[str(file)],capture_output=True,creationflags=0x08000000,timeout=600)
    if p.returncode or not file.is_file():raise ValueError('编码失败 '+p.stderr.decode('utf8','replace')[-200:])
    return file.name

def imported(kind,value):
    if kind not in ['sound','picture']:raise ValueError()
    path=Path(value)
    if path.suffix.lower() not in (['.mp3','.wav','.ogg','.m4a'] if kind=='sound' else ['.png','.jpg','.jpeg','.webp']):raise ValueError('不支持的资源')
    if path.stat().st_size>64000000:raise ValueError('文件过大')
    out=DATA/kind;out.mkdir(exist_ok=True)
    name=secrets.token_hex(12)+path.suffix.lower()
    shutil.copyfile(path,out/name)
    return kind+'/'+name

def extra_model(folder,filename=None):
    folder=folder.resolve()
    errors=[]
    files=[f for group in ix._enumerate(folder,errors).values() for f in group]
    entry=lib.build(folder,files,errors)
    uid='tmp'+secrets.token_hex(9)
    entry['pub']['id']=uid
    entry['available']={folder/r:'media/'+uid+'/'+quote_url(r) for r in entry['pub']['models']}
    lib.temporary[uid]=entry
    if filename:
        path=Path(filename).resolve()
        if path not in entry['available']:raise ValueError('骨架或配套图集不完整。')
        return entry['available'][path]
    ix._hash_files({folder:files},DATA,errors,None,False)
    h=ix._digests(entry['files'],entry['models'],entry['skeletons'],entry['atlases'],entry['images'],entry['pages'],entry['partial'])
    candidate=dict(models=entry['models'],hashes=h)
    entry['pub']['digest']=h['full']
    entry['pub']['matches']=[dict(id=id,kind=k) for id,e in lib.index.items() if 'hashes' in e and (k:=ix.relation(candidate,e))]
    return entry['pub']
from urllib.parse import quote as quote_url
def unpack(archive):
    import zipfile
    out=Path(tmp.name)/secrets.token_hex(10);out.mkdir()
    with zipfile.ZipFile(archive) as z:
        if len(z.infolist())>5000 or sum(i.file_size for i in z.infolist())>2**31:raise ValueError('ZIP 超过 2 GiB 或 5000 项')
        for i in z.infolist():
            name=i.filename.replace('\\','/')
            path=Path(name)
            if path.is_absolute() or path.drive or '..' in path.parts or any(os.path.isreserved(p) for p in path.parts) or not (out/path).resolve().is_relative_to(out):raise ValueError('ZIP 中存在不支持的路径')
            if i.is_dir():continue
            if path.suffix.lower() not in ['.modfile','.mod','.atlas','.skel','.png','.jpg','.jpeg','.webp','.gif','.txt','.json','.ogg','.m4a','.mp3','.wav','.md']:
                raise ValueError('压缩包包含不受支持的文件 '+path.name)
            dest=out/path;dest.parent.mkdir(exist_ok=True,parents=True)
            with z.open(i) as a,dest.open('xb') as b:shutil.copyfileobj(a,b)
    ls=list(out.iterdir())
    return ls[0] if len(ls)==1 and ls[0].is_dir() else out
def dispatch(op,b):
    if args.headless and op=='endtest':
        stopping.set()
        return True
    if op=='reopen' and not args.headless:
        if not windows.activate():open_app(url)
        return True
    if op=='window':
        if args.headless or not desktop_enabled:return False
        return windows.attach(b['role'],b['nonce'])
    if op=='ping':return lib.state
    if op=='locateCSV':
        path=HOME/CSV_NAME
        if path.is_file():subprocess.Popen([str(Path(os.environ['SystemRoot'])/'explorer.exe'),'/select,',str(path)])
        else:os.startfile(str(HOME))
        return True
    if op=='list':
        with lib.lock:return dict(rows=lib.snapshot,status=lib.state,prefs=lib.settings(),encoder=bool(encoder()),catalog=lib.catalog.describe())
    if op=='prefs':return lib.settings()
    if op=='set':return lib.prefs_update(b)
    if op=='refresh':return lib.refresh(bool(b.get('verify')))
    if op=='root':
        if lib.state['busy']:raise ValueError('请等待当前扫描完成')
        chosen=choose('root')
        if not chosen:return False
        root=Path(chosen).resolve()
        if root==DATA or DATA.is_relative_to(root) or root==Path(root.anchor):raise ValueError('请选择具体的 Mod 目录')
        with lib.lock:
            if lib.state['busy']:raise ValueError('请等待扫描完成再更换目录')
            lib.prefs['root']=str(root);lib.save()
            lib.index={};lib.snapshot=[];lib.temporary.clear()
            lib.update(revision=lib.state['revision']+1)
            return lib.refresh()
    if op in ('toggle','rename'):return lib.modify({**b,'op':op})
    if op=='except':
        with lib.lock:
            name=lib.index[b['id']]['pub']['name']
            wl=lib.prefs.setdefault('whitelist',[])
            if name in wl:wl.remove(name)
            else:wl.append(name)
            lib.save()
        return True
    if op=='folder':
        p=lib.index[b['id']]['path'] if b.get('id') else DATA
        if p.is_dir():os.startfile(str(p))
        return True
    if op=='select':
        kind=b['kind']
        if kind not in ('skel','picture','sound','candidate','root'):raise ValueError()
        path=choose(kind)
        if not path:return None
        if kind in ('picture','sound'):return imported(kind,path)
        if kind=='skel':return extra_model(Path(path).parent,path)
        if kind=='candidate' or kind=='root':
            if lib.state['busy']:raise ValueError('请待校验完成后再比较')
            item=extra_model(unpack(path) if kind=='candidate' else Path(path))
            item['name']=Path(path).name
            return item
    if op=='manifest':
        id,rel=b['id'],b['path']
        sk=lib.resource(id,rel)
        e=lib.index.get(id) or lib.temporary[id]
        if sk not in e['available']:return None
        return manifest(sk,e['available'])
    if op=='resolve':
        name=b['name'].lower()
        items=[p for e in lib.index.values() for f,p in e['available'].items() if f.name.lower()==name
               and f.stat().st_size==b.get('bytes') and abs(f.stat().st_mtime_ns//1000000-b.get('mtime',0))<=1]
        return items[0] if len(items)==1 else None
    if op=='prepare':
        if not encoder():raise ValueError('FFmpeg 不可用')
        uid=secrets.token_hex(12);(Path(tmp.name)/uid).mkdir()
        jobs.add(uid);return uid
    if op in ('encode','cancel'):
        uid=b['id']
        if uid not in jobs:return False
        d=Path(tmp.name)/uid
        if op=='encode':return 'result/'+uid+'/'+encode(d,b)
        jobs.remove(uid);shutil.rmtree(d,ignore_errors=True);return True
    raise ValueError('未知操作')
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def reply(self,s,data,mime='application/json'):
        if isinstance(data,Path):
            mime=TYPES.get(data.suffix.lower(),'text/plain; charset=utf-8' if data.name=='LICENSE' else 'application/octet-stream')
            size=data.stat().st_size
        else:
            data=json.dumps(data,ensure_ascii=False).encode('utf8')
            size=len(data)
        self.send_response(s)
        self.send_header('Content-Length',str(size))
        self.send_header('Content-Type',mime)
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cache-Control','no-store' if '/portraits/' not in self.path and '/heads/' not in self.path else 'private, max-age=7200')
        self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'")
        self.end_headers()
        if isinstance(data,Path):
            with data.open('rb') as f:shutil.copyfileobj(f,self.wfile)
        else:self.wfile.write(data)
    def handle_one(self,post):
        global last
        raw=urlsplit(self.path).path
        if self.headers.get('Host')!=host or not raw.startswith(prefix) or (post and self.headers.get('Origin')!='http://'+host):return self.reply(403,False)
        path=unquote(raw[len(prefix):])
        if '\\' in path or ':' in path or '..' in path.split('/') or '\x00' in path:return self.reply(400,False)
        last=time.monotonic()
        if post:
            length=int(self.headers.get('Content-Length',0))
            if not 0<=length<=48000000:raise ValueError('数据过大')
            if path.startswith('frame/'):
                _,uid,n=path.split('/')
                if uid not in jobs or not re.fullmatch(r'\d{5,6}',n):raise ValueError()
                data=self.rfile.read(length)
                if not data.startswith(b'\x89PNG'):raise ValueError()
                (Path(tmp.name)/uid/(n+'.png')).write_bytes(data)
                return self.reply(200,True)
            if not path.startswith('api/') or self.headers.get_content_type()!='application/json' or length>4000000:raise ValueError('请求无效')
            return self.reply(200,dispatch(path[4:],json.loads(self.rfile.read(length))))
        if path.startswith('media/'):
            _,ident,rel=path.split('/',2);f=lib.resource(ident,rel)
        elif re.fullmatch(r'(sound|picture)/[0-9a-f]{24}\.[a-z0-9]{3,4}',path):f=DATA/path
        elif path.startswith('result/'):
            _,uid,name=path.split('/')
            if uid not in jobs or name not in ('result.gif','result.apng','result.mp4'):raise ValueError()
            f=Path(tmp.name)/uid/name
        elif re.fullmatch(r'(?:portraits|heads)/char\d{6}\.webp',path):
            base=(HOME/'Catalog').resolve()
            f=(base/path).resolve()
            if not f.is_relative_to(base):raise ValueError('Invalid image path')
        elif path=='malgun.ttf':f=Path(os.environ['SystemRoot'])/'Fonts/malgun.ttf'
        else:
            f=(ASSETS/(path or 'index.html')).resolve()
            if not f.is_relative_to(ASSETS):raise ValueError()
        if not f.is_file():return self.reply(404,False)
        self.reply(200,f)
    def run(self,post):
        try:self.handle_one(post)
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
        except Exception as e:
            try:self.reply(400,{'error':str(e)[:360]})
            except OSError:pass
    def do_GET(self):self.run(False)
    def do_POST(self):self.run(True)

def open_app(url):
    global desktop_enabled
    for folder,rel in [('ProgramFiles','Google/Chrome'),('LOCALAPPDATA','Google/Chrome'),
                       ('ProgramFiles(x86)','Google/Chrome'),('ProgramFiles(x86)','Microsoft/Edge'),
                       ('ProgramFiles','Microsoft/Edge')]:
        if not os.getenv(folder):continue
        exe=Path(os.environ[folder])/rel/'Application'/('chrome.exe' if rel.endswith('Chrome') else 'msedge.exe')
        if not exe.is_file():continue
        try:
            desktop_enabled=True
            # Isolate the theme from a light Chrome instance already running on the PC.
            browser_dir=Path(tmp.name)/exe.stem
            proc=subprocess.Popen([str(exe),'--app='+url,'--user-data-dir='+str(browser_dir),
                                   '--force-dark-mode','--no-first-run','--no-default-browser-check',
                                   '--disable-background-networking','--disable-sync','--disk-cache-size=4194304',
                                   *windows.switches()])
            # A browser that is already running forwards its request and exits successfully.
            try:
                if proc.wait(.25):continue
            except subprocess.TimeoutExpired:pass
            return
        except OSError:continue
    desktop_enabled=False
    webbrowser.open(url)

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--headless',action='store_true');ap.add_argument('--root');ap.add_argument('--portfile')
    args=ap.parse_args()
    desktop.set_dpi()
    windows=desktop.Windows(DATA)
    desktop_enabled=False
    tmp=tempfile.TemporaryDirectory(prefix='BD2View-',ignore_cleanup_errors=True)
    # A second desktop launch should open the running library, never race its settings.
    instance=None
    if not args.headless:
        import msvcrt
        instance=(DATA/'session.lock').open('a+b')
        try:
            instance.seek(0);msvcrt.locking(instance.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:
            for _ in range(12):
                time.sleep(.15);instance.seek(1)
                address=instance.read(160).decode('ascii','ignore')
                if re.fullmatch(r'http://127\.0\.0\.1:[0-9]{1,5}/[A-Za-z0-9_-]{30}/',address):
                    import http.client
                    u=urlsplit(address)
                    client=http.client.HTTPConnection('127.0.0.1',u.port,timeout=3)
                    try:
                        client.request('POST',u.path+'api/reopen',b'{}',{'Origin':'http://'+u.netloc,'Content-Type':'application/json'})
                        if client.getresponse().status==200:break
                    except (OSError,http.client.HTTPException):continue
                    finally:client.close()
            raise SystemExit
        instance.seek(0);instance.truncate();instance.write(b'#');instance.flush()
    lib=Library(args.root);jobs=set();stopping=threading.Event()
    prefix='/'+secrets.token_urlsafe(22)+'/'
    ThreadingHTTPServer.request_queue_size=64
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    host='127.0.0.1:'+str(server.server_port);last=time.monotonic()
    url='http://'+host+prefix
    if args.portfile:
        with open(args.portfile,'x',encoding='utf-8') as f:f.write(url)
    if not args.headless:
        instance.write(url.encode('ascii'));instance.flush()
        open_app(url)
    elif sys.stdout:print(url,flush=True)
    server.timeout=2
    try:
        while not stopping.is_set() and (DIALOG.locked() or lib.state['busy'] or time.monotonic()-last<165):server.handle_request()
    finally:
        if instance:
            instance.truncate(1);instance.close()
        server.server_close();tmp.cleanup()

