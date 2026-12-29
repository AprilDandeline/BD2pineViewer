"""Windows desktop placement for the local Viewer app and its popup windows.
Only a matching ephemeral page title can register a window. No window handle,
command, color or screen coordinates are accepted through the local API.
"""
import ctypes as c
from ctypes import wintypes as w
import threading,time,json,os,re
from pathlib import Path

roles={'library':(1390,860),'viewer':(1360,840),'compare':(1460,866)}
def fit(work,old,kind,dpi):
    left,top,right,bottom=work
    scale=dpi/96
    pad=min(round(12*scale),max(0,(right-left-600)//2),max(0,(bottom-top-400)//2))
    x0,y0=left+pad,top+pad
    rw,rh=right-left-2*pad,bottom-top-2*pad
    dw,dh=roles[kind]
    factor=dpi/max(48,old.get('dpi',96))
    width=min(rw,max(602,round(old.get('w',dw)*factor)))
    height=min(rh,max(414,round(old.get('h',dh)*factor)))
    x=left+round(old['dx']*factor) if 'dx' in old else x0+(rw-width)//2
    y=top+round(old['dy']*factor) if 'dy' in old else y0+(rh-height)//2
    return max(x0,min(x,right-pad-width)),max(y0,min(y,bottom-pad-height)),width,height

if os.name=='nt':
    u=c.WinDLL('user32',use_last_error=True)
    d=c.WinDLL('dwmapi')
    class Monitor(c.Structure):
        _fields_=[('size',w.DWORD),('full',w.RECT),('work',w.RECT),('flags',w.DWORD)]
    H=w.HWND
    def link(dll,name,ret,*arg):
        f=getattr(dll,name)
        f.argtypes=arg;f.restype=ret
        return f
    enumcb=c.WINFUNCTYPE(w.BOOL,H,w.LPARAM)
    enum=link(u,'EnumWindows',w.BOOL,enumcb,w.LPARAM)
    title=link(u,'GetWindowTextW',c.c_int,H,w.LPWSTR,c.c_int)
    cls=link(u,'GetClassNameW',c.c_int,H,w.LPWSTR,c.c_int)
    ismax=link(u,'IsZoomed',w.BOOL,H)
    ismini=link(u,'IsIconic',w.BOOL,H)
    valid=link(u,'IsWindow',w.BOOL,H)
    visible=link(u,'IsWindowVisible',w.BOOL,H)
    pid=link(u,'GetWindowThreadProcessId',w.DWORD,H,c.POINTER(w.DWORD))
    getrect=link(u,'GetWindowRect',w.BOOL,H,c.POINTER(w.RECT))
    show=link(u,'ShowWindowAsync',w.BOOL,H,c.c_int)
    move=link(u,'SetWindowPos',w.BOOL,H,H,c.c_int,c.c_int,c.c_int,c.c_int,w.UINT)
    near=link(u,'MonitorFromRect',H,c.POINTER(w.RECT),w.DWORD)
    getinfo=link(u,'GetMonitorInfoW',w.BOOL,H,c.POINTER(Monitor))
    caption=link(d,'DwmSetWindowAttribute',w.LONG,H,w.DWORD,c.c_void_p,w.DWORD)
    def set_dpi():
        try:u.SetProcessDpiAwarenessContext(c.c_void_p(-4))
        except AttributeError:u.SetProcessDPIAware()
    def monitor(rect):
        inf=Monitor();inf.size=c.sizeof(inf)
        m=near(c.byref(rect),2)
        if not getinfo(m,c.byref(inf)):raise OSError('No monitor')
        try:
            x,y=w.UINT(),w.UINT()
            hr=c.windll.shcore.GetDpiForMonitor(H(m),0,c.byref(x),c.byref(y))
            dpi=x.value if hr==0 else 96
        except (OSError,AttributeError):dpi=96
        r=inf.work
        return (r.left,r.top,r.right,r.bottom),dpi,inf.full
    def find(mark):
        found=[]
        @enumcb
        def check(hwnd,_):
            if not visible(hwnd):return True
            buf=c.create_unicode_buffer(160)
            cls(hwnd,buf,160)
            if not buf.value.startswith('Chrome_WidgetWin_'):return True
            title(hwnd,buf,160)
            if mark in buf.value:
                found.append(hwnd);return False
            return True
        enum(check,0)
        return next(iter(found),None)
    def tint(h,kind):
        # DWMWA_USE_IMMERSIVE_DARK_MODE, CAPTION_COLOR, TEXT_COLOR, BORDER_COLOR.
        # Unsupported attributes on older Windows builds fall back to the system frame.
        color=0x252525 if kind=='library' else 0x333333
        result=[]
        for k,v in [(20,1),(35,color),(36,0xf0f0f0),(34,color)]:
            n=w.DWORD(v);result.append(caption(h,k,c.byref(n),4))
        return result[1]==0
else:
    def set_dpi():pass

class Windows:
    def __init__(self,data):
        self.path=Path(data)/'windows.json';self.lock=threading.Lock()
        self.sizes={};self.watching={}
        try:
            obj=json.loads(self.path.read_text('utf8'))
            for kind,values in obj.items():
                if kind in roles and isinstance(values,dict) and all(type(n) is int and abs(n)<200000 for n in values.values()):
                    self.sizes[kind]=values
        except (AttributeError,OSError,ValueError):pass
    def plan(self,kind):
        old=self.sizes.get(kind,{})
        x=old.get('x',0);y=old.get('y',0)
        work,dpi,_=monitor(w.RECT(x,y,x+old.get('w',10),y+old.get('h',10)))
        return fit(work,old,kind,dpi),dpi
    def switches(self):
        try:
            (x,y,width,height),dpi=self.plan('library')
            return ['--window-size=%d,%d'%(round(width*96/dpi),round(height*96/dpi)),
                    '--window-position=%d,%d'%(round(x*96/dpi),round(y*96/dpi))]
        except Exception:return []
    def foreground(self):
        active=link(u,'GetForegroundWindow',H)()
        with self.lock:return active if active in self.watching else None
    def activate(self):
        with self.lock:
            for h,k in self.watching.items():
                if k!='library' or not valid(h):continue
                if ismini(h):show(h,9)
                u.SetForegroundWindow(H(h))
                return True
        return False
    def attach(self,kind,nonce):
        if kind not in roles or not re.fullmatch('[a-z0-9]{18}',nonce) or os.name!='nt':return False
        for i in range(26):
            h=find('BD2pineViewer · '+nonce)
            if h:break
            time.sleep(.04)
        if not h:return False
        p=w.DWORD()
        if not pid(h,c.byref(p)):return False
        with self.lock:
            if h in self.watching:return True
            self.watching[h]=kind
        try:
            (x,y,width,height),dpi=self.plan(kind)
            dark=tint(h,kind)
            old=self.sizes.get(kind,{})
            maximized=old.get('max',0)
            if ismax(h) and not maximized:
                show(h,9)
                for _ in range(20):
                    if not ismax(h):break
                    time.sleep(.02)
            if not ismax(h):move(h,None,x,y,width,height,0x14)
            if maximized and not ismax(h):show(h,3)
            threading.Thread(target=self.track,args=(h,p.value,kind),daemon=True).start()
            return {'dark':dark}
        except Exception:
            with self.lock:self.watching.pop(h,None)
            return False
    def track(self,h,process,kind):
        last=None;lastSeen=None;at=time.monotonic()
        try:
            while True:
                time.sleep(.18)
                proc=w.DWORD();r=w.RECT()
                if not valid(h) or not pid(h,c.byref(proc)) or proc.value!=process:break
                if ismini(h) or not visible(h) or not getrect(h,c.byref(r)):continue
                work,dpi,screen=monitor(r)
                if (r.left,r.top,r.right,r.bottom)==(screen.left,screen.top,screen.right,screen.bottom):continue
                if ismax(h):
                    value={**self.sizes.get(kind,{}),'max':1}
                else:
                    width,height=r.right-r.left,r.bottom-r.top
                    if width<350 or height<230:continue
                    value=dict(x=r.left,y=r.top,w=width,h=height,dx=r.left-work[0],dy=r.top-work[1],dpi=dpi,max=0)
                if value!=lastSeen:
                    lastSeen=value;at=time.monotonic()
                if last!=value and time.monotonic()-at>=.3:
                    tint(h,kind)
                    self.save(kind,value);last=value
        finally:
            if lastSeen and lastSeen!=last:self.save(kind,lastSeen)
            with self.lock:self.watching.pop(h,None)
    def save(self,kind,value):
        with self.lock:
            if self.sizes.get(kind)==value:return
            self.sizes[kind]=value
            try:
                temp=self.path.with_suffix('.tmp')
                temp.write_text(json.dumps(self.sizes,indent=2),'utf8')
                temp.replace(self.path)
            except OSError:pass

