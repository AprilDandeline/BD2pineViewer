import os,unittest,tempfile
from pathlib import Path
from characters import Catalog,CSV_NAME

class TableTest(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home=Path(temp.name)
        self.csv=self.home/CSV_NAME
    def test_read_refresh(self):
        c=Catalog(self.home)
        self.assertTrue(c.warning)
        original='CHARACTER,ID,COSTUME,IDLE,CUTSCENE\nHelen,char000101,Flower,,\n,char000102,Mountain,,\n,illust_dating99_2,Date,,'
        self.csv.write_text(original,'utf-8-sig')
        c.reload()
        self.assertFalse(c.warning)
        self.assertEqual(c.label(['cutscene_char000102_a'])[:2],['Helen','Mountain'])
        self.assertEqual(c.label(['illust_dating99_2'])[1],'Date')
        self.csv.write_text(original.replace('Helen','Rose'),'utf8')
        c.reload()
        self.assertEqual(c.data['db']['char000101'][2],'Rose')
        self.csv.write_text('bad,data\n1,2','utf8')
        c.reload()
        self.assertTrue(c.warning)
        self.assertEqual(c.names['char000102'][0],'Rose')
    def test_translation(self):
        self.csv.write_text('CHARACTER,ID,COSTUME,CHARACTER_ZH,COSTUME_ZH\nA,char000101,Red,角色甲,红\n,char000102,Green,,绿','utf8')
        c=Catalog(self.home)
        self.assertEqual(c.data['db']['char000102'][:4],['角色甲','绿','A','Green'])

@unittest.skipUnless(os.name=='nt','Requires Windows')
class PickerTest(unittest.TestCase):
    def test_all_filters(self):
        import picker as m
        for kind in m.TYPES:
            with m.configured(kind,True) as d:
                mode=m.DWORD()
                m.checked(m.call(d,10,(m.Ptr,m.ct.byref(mode))))
                self.assertEqual(bool(mode.value & m.PICK_FOLDERS),kind=='root')
    def test_shell_path(self):
        import picker as m
        from uuid import UUID
        folder=Path(__file__).resolve().parent
        with m.configured('root',False) as d:
            shell=m.ct.WinDLL('shell32')
            fn=shell.SHCreateItemFromParsingName
            fn.argtypes=[m.Wide,m.Ptr,m.ct.c_char_p,m.ct.POINTER(m.Ptr)]
            item=m.Ptr()
            m.checked(fn(str(folder),None,UUID('43826d1e-e718-42ee-bc55-a1e261c37bfe').bytes_le,m.ct.byref(item)))
            try:
                self.assertEqual(Path(m.get_path(item)),folder)
                m.checked(m.call(d,12,(m.Ptr,item)))
            finally:m.release(item)
if __name__=='__main__':unittest.main()

