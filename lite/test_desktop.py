"""Regression checks for DPI scaling, taskbar placement and independent windows."""
import unittest,tempfile
from desktop import Windows,fit,roles

class PlacementTests(unittest.TestCase):
    def test_bounds(self):
        for kind in roles:
            for dpi in (96,120,144,192):
                for rect in [(0,0,1920,1020),(64,0,1366,768),(-1440,36,0,900),(0,0,800,540)]:
                    l,t,r,b=rect
                    for old in [{},{'dx':5000,'dy':-300,'w':3400,'h':1600,'dpi':120}]:
                        x,y,width,height=fit(rect,old,kind,dpi)
                        self.assertGreaterEqual(x,l)
                        self.assertGreaterEqual(y,t)
                        self.assertLessEqual(x+width,r)
                        self.assertLessEqual(y+height,b)
    def test_memory(self):
        with tempfile.TemporaryDirectory() as tmp:
            ui=Windows(tmp)
            for i,key in enumerate(roles):
                ui.save(key,dict(dx=36,dy=50,w=1044+i*130,h=578+i*50,dpi=96,max=i%2))
            other=Windows(tmp)
            self.assertEqual(other.sizes,ui.sizes)
            self.assertEqual(fit((0,0,1920,1020),other.sizes['library'],'library',96),(36,50,1044,578))
            self.assertEqual(fit((0,0,2160,1440),other.sizes['viewer'],'viewer',144),(54,75,1761,942))
    def test_no_handle_api(self):
        with tempfile.TemporaryDirectory() as tmp:
            ui=Windows(tmp)
            self.assertFalse(ui.attach('other','0'*18))
            self.assertFalse(ui.attach('viewer','bad value'))
if __name__=='__main__':unittest.main()

