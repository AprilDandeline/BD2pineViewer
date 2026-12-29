"""Run in an isolated temporary folder. No external browser or Mod is required."""
import unittest, tempfile, zipfile, time, os, json
from pathlib import Path
from types import SimpleNamespace

class LiteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        global app, ix, lib
        cls.scope=tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.scope.cleanup)
        cls.base=Path(cls.scope.name)
        cls.root=cls.base/'library'
        cls.root.mkdir()
        os.environ['BD2_LITE_DATA']=str(cls.base/'data')
        import main as app, indexer as ix, library_lite as lib
        app.tmp=SimpleNamespace(name=str(cls.base))
        cls.library=app.lib=lib.Library(str(cls.root))
        cls.wait()
    @classmethod
    def wait(cls):
        end=time.monotonic()+12
        while cls.library.state['busy'] and time.monotonic()<end:time.sleep(.05)
        assert not cls.library.state['busy'] and not cls.library.state.get('error')
    def make(self,folder,skeleton=b's1',img=b'p1',name='char000201'):
        folder.mkdir(parents=True,exist_ok=True)
        (folder/(name+'.atlas')).write_text(name+'.png\nsize: 1, 1\n','utf8')
        (folder/(name+'.skel')).write_bytes(skeleton)
        (folder/(name+'.png')).write_bytes(img)
        (folder/(name+'.modfile')).write_text('{}','utf8')
    def test_content(self):
        r=self.root
        for name in ('a','copy','core','part'):self.make(r/name)
        (r/'core/extra.txt').write_text('tag')
        self.make(r/'part/side',b's2',b'p2','char000202')
        self.make(r/'bones',b's1',b'p3')
        self.make(r/'page',b's3',b'p1')
        self.make(r/'unique',b's4',b'p4')
        (r/'unique/config.json').write_text('{"settings":true}')
        self.library.refresh();self.wait()
        d={x['pub']['name']:x for x in self.library.index.values()}
        self.assertEqual(len(d['part']['models']),2)
        self.assertFalse(d['unique']['pub']['issues'])
        self.assertIn('char000201.modfile',d['a']['pub']['conflicts'])
        for k,t in [('copy','exact'),('core','assets'),('part','partial'),('bones','skeleton'),('page','texture'),('unique','')]:
            self.assertEqual(ix.relation(d['a'],d[k]),t)
        probe=self.base/'test-new'
        self.make(probe)
        x=app.extra_model(probe)
        self.assertEqual(next(m['kind'] for m in x['matches'] if m['id']==d['a']['pub']['id']),'exact')
        self.assertEqual(x['digest'],d['copy']['pub']['digest'])
        with self.assertRaises(FileNotFoundError):self.library.resource(d['a']['pub']['id'],'../copy/char000201.png')
    def test_temp_archive(self):
        with zipfile.ZipFile(self.base/'a.zip','w') as f:f.writestr('safe/char000201.png',b'p')
        self.assertTrue((app.unpack(self.base/'a.zip')/'char000201.png').is_file())
        for n in ['../outside.png',r'C:\outside.png','safe/filename.exe']:
            with zipfile.ZipFile(self.base/'b.zip','w') as f:f.writestr(n,b'invalid')
            with self.assertRaises(ValueError):app.unpack(self.base/'b.zip')
        self.assertFalse((self.base/'outside.png').exists())
    def test_author_pair(self):
        a=self.base/'date/A_base/illust_dating1.skel'
        b=self.base/'date/B_ext/illust_dating1_2.skel'
        b.parent.mkdir(parents=True)
        b.with_suffix('.modfile').write_text(json.dumps({'interactions':{'groups':[{}],'points':[{'group':0,'click':{'next':'stage'}}]}}))
        for f in (a,b):
            x=lib.manifest(f,{a:'base',b:'author'})
            self.assertEqual((x['base'],x['author']),('base','author'))
    def test_no_overwrite(self):
        r=self.root/'both'
        self.make(r,name='char000501')
        (r/'char000501.mod').write_bytes(b'keep')
        self.library.refresh();self.wait()
        with self.assertRaises(ValueError):
            self.library.modify(dict(op='toggle',id=lib.token(r),states={'char000501.modfile':False}))
        self.assertEqual((r/'char000501.mod').read_bytes(),b'keep')
        self.assertTrue((r/'char000501.modfile').is_file())
if __name__=='__main__':unittest.main()


