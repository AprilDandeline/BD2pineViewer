"""Run from a clean checkout with Python 3.13 on Windows x64."""
from __future__ import annotations

import hashlib,json,os,shutil,subprocess,sys,tempfile,zipfile
from pathlib import Path
from html.parser import HTMLParser
from characters import CSV_NAME,Catalog

HOME=Path(__file__).resolve().parent
VERSION='1.5.1'
NAME='BD2pineViewer-'+VERSION
PROGRAM='BD2pineViewer.exe'
SOURCE=('main.py','desktop.py','picker.py','characters.py','library_lite.py','indexer.py',
        'test_library.py','test_external.py','test_desktop.py','verify_release.py','build.py',
        'README.md','使用说明.md','NOTICE.md','requirements-build.txt','.gitignore','logo.ico',CSV_NAME)
LICENSES=('web/LICENSE','web/LICENSE-Lucide.txt','web/viewer/assets/js/SPINE-RUNTIMES-LICENSE.txt')
PUBLIC_TYPES={'.js','.html','.css','.png','.txt'}

def require(ok,message):
    if not ok:raise RuntimeError(message)

class Links(HTMLParser):
    def __init__(self,page):
        super().__init__()
        self.page=page
    def handle_starttag(self,tag,attrs):
        if tag not in ('script','link','img'):return
        a=dict(attrs)
        rel=a.get('src',a.get('href',''))
        if rel and not rel.startswith(('data:','https:')):
            target=(self.page.parent/rel).resolve()
            require(target.is_relative_to(HOME/'web') and target.is_file(),f'{self.page.name}: {rel} missing')

def inputs():
    src=[HOME/name for name in SOURCE]
    assets=[]
    for f in src+[HOME/l for l in LICENSES]:
        require(f.is_file() and f.stat().st_size,'Missing '+str(f))
    for f in sorted((HOME/'web').rglob('*')):
        if not f.is_file():continue
        require(f.resolve().is_relative_to(HOME/'web') and (f.suffix in PUBLIC_TYPES or f.name=='LICENSE'),'Unexpected resource '+f.name)
        if f.suffix=='.html':Links(f).feed(f.read_text('utf8'))
        if f.suffix=='.js' and shutil.which('node'):
            subprocess.run(['node','--check',str(f)],check=True,cwd=HOME)
        assets.append(f)
    catalog=Catalog(HOME)
    require(not catalog.warning and catalog.names,'Invalid external table · '+catalog.warning)
    external=[HOME/CSV_NAME]
    meta=HOME/'Catalog/metadata.json'
    if meta.is_file():external.append(meta)
    for sub in ('heads','portraits'):
        for code in catalog.data[sub]:
            f=HOME/'Catalog'/sub/(code+'.webp')
            require(f.resolve().is_relative_to(HOME/'Catalog') and f.read_bytes()[8:12]==b'WEBP','Invalid image '+f.name)
            external.append(f)
    print('Verified CSV',len(catalog.names),'heads',len(catalog.data['heads']),'portraits',len(catalog.data['portraits']),flush=True)
    return sorted(set(src+assets+external)),external

def pack(dst,entries):
    with zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name,src in entries:
            z.write(src,dst.stem+'/'+name)
    with zipfile.ZipFile(dst) as z:
        require(z.testzip() is None and len(set(z.namelist()))==len(z.namelist()),'Archive check failed')
        require(all('/Data/' not in x and '__pycache__' not in x for x in z.namelist()),'Private data in package')

def main():
    from PyInstaller.archive.readers import CArchiveReader
    from verify_release import verify
    require(sys.platform=='win32' and sys.maxsize>2**32,'Use Windows x64')
    env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','PYTHONUTF8':'1'}
    subprocess.run([sys.executable,'-B','-m','unittest','-v','test_library','test_desktop','test_external'],cwd=HOME,env=env,check=True)
    src,external=inputs()
    out=HOME/'dist';out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out,prefix='stage-',ignore_cleanup_errors=True) as tmp:
        temp=Path(tmp)
        subprocess.run([sys.executable,'-m','PyInstaller','--noconfirm','--noconsole','--onefile',
                         '--name','BD2pineViewer','--icon',str(HOME/'logo.ico'),'--add-data',str(HOME/'web')+';web',
                         '--distpath',str(temp/'bin'),'--workpath',str(temp/'build'),'--specpath',str(temp),str(HOME/'main.py')],
                         cwd=HOME,check=True,env=env)
        exe=temp/'bin'/PROGRAM
        require(exe.is_file(),'Missing executable')
        embedded=[k.lower().replace('\\','/') for k in CArchiveReader(str(exe)).toc]
        require(not any(k.endswith(('.csv','catalog.json','metadata.json','.webp','.sqlite3')) or 'tkinter' in k for k in embedded),'External data or Tk was bundled')
        require(any(k.endswith('viewer/dating/catalog.js') for k in embedded),'Missing interaction rules')
        print('EXE',exe.stat().st_size,'bytes. CSV and thumbnail data verified external.',flush=True)
        pkg=temp/(NAME+'-Lite.zip');code=temp/(NAME+'-Source.zip')
        relative=lambda f:f.relative_to(HOME).as_posix()
        pack(pkg,[(PROGRAM,exe),('使用说明.md',HOME/'使用说明.md'),('NOTICE.md',HOME/'NOTICE.md')]+
             [('licenses/'+Path(k).name,HOME/k) for k in LICENSES]+[(relative(f),f) for f in external])
        pack(code,[(relative(f),f) for f in src])
        verify(pkg,temp/'unpacked')
        for p in (pkg,code):
            sha=hashlib.sha256(p.read_bytes()).hexdigest()
            print(p.name,p.stat().st_size,sha,flush=True)
            p.replace(out/p.name)
            (out/(p.name+'.sha256')).write_text(sha+'  '+p.name+'\n',encoding='ascii')
if __name__=='__main__':main()

