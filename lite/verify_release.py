"""Use only with a package produced in this build. The probe modifies a disposable copy."""
from pathlib import Path
import http.client,json,subprocess,os,time,zipfile
from urllib.parse import urlsplit
from characters import CSV_NAME

def require(ok,msg):
    if not ok:raise RuntimeError(msg)

def verify(archive,work):
    work.mkdir()
    with zipfile.ZipFile(archive) as z:z.extractall(work)
    release=work/archive.stem
    names=release/CSV_NAME
    root=work/'mods';root.mkdir()
    item=root/'Probe'
    item.mkdir()
    (item/'cutscene_char999999.mod').write_text('{}','utf8')
    proof='CHARACTER,ID,COSTUME\nLocalTest,char999999,Old\n'
    names.write_text(proof,'utf-8-sig')
    endpoint=work/'url.txt'
    proc=subprocess.Popen([str(release/'BD2pineViewer.exe'),'--headless','--portfile',str(endpoint),'--root',str(root)],
                          cwd=release,env={**os.environ,'BD2_LITE_DATA':str(work/'profile')},
                          creationflags=subprocess.CREATE_NO_WINDOW)
    server=None
    def call(path,body=None):
        con=http.client.HTTPConnection('127.0.0.1',server.port,timeout=15)
        try:
            if body is None:
                con.request('GET',server.path+path)
            else:
                con.request('POST',server.path+'api/'+path,json.dumps(body),
                            {'Content-Type':'application/json','Origin':'http://'+server.netloc})
            reply=con.getresponse();raw=reply.read()
            require(reply.status==200,'Probe failed · '+path)
            return raw if body is None else json.loads(raw)
        finally:con.close()
    def snapshot():
        for _ in range(200):
            result=call('list',{})
            if not result['status']['busy']:return result
            time.sleep(.08)
        raise TimeoutError('Scan timeout')
    try:
        for _ in range(500):
            if endpoint.is_file() and endpoint.stat().st_size>0:break
            if proc.poll() is not None:raise RuntimeError('Executable stopped before startup')
            time.sleep(.1)
        server=urlsplit(endpoint.read_text('utf8'))
        require(server.hostname=='127.0.0.1','Bad host')
        for path in ('','desktop.js','app.js','app.css','messages.js','icons.js','viewer/index.html','viewer/compare.html','viewer/bridge.js','viewer/dating/catalog.js'):
            require(len(call(path))>60,'Missing or empty file · '+path)
        data=snapshot()
        for key in ('heads','portraits'):
            if data['catalog'][key]:
                require(call(key+'/'+data['catalog'][key][0]+'.webp')[8:12]==b'WEBP','Missing image')
        require(data['rows'][0]['label'][:2]==['LocalTest','Old'],'CSV mapping failed')
        names.write_text(proof.replace('Old','New'),'utf8')
        call('refresh',{})
        result=snapshot()
        require(result['rows'][0]['label'][:2]==['LocalTest','New'],'CSV hot reload failed')
        names.write_text('bad,input\n1,2','utf8')
        call('refresh',{})
        result=snapshot()
        require(result['catalog']['csvWarning'] and result['rows'][0]['label'][1]=='New','Expected last good CSV after an invalid edit')
        print('Packaged app passed startup, static assets and CSV reload checks',flush=True)
    finally:
        if server:
            try:call('endtest',{})
            except (OSError,RuntimeError):pass
        try:proc.wait(8)
        except subprocess.TimeoutExpired:proc.terminate();proc.wait(5)

