"""Windows common item dialog. Called on the local HTTP request's own STA thread.
COM method order and flags follow ShObjIdl_core.h in the Windows SDK.
"""
import ctypes as ct
from ctypes import wintypes as wt
from contextlib import contextmanager
from uuid import UUID

Ptr=ct.c_void_p
DWORD=wt.DWORD
Wide=wt.LPCWSTR
class Filter(ct.Structure):
    _fields_=[('label',Wide),('glob',Wide)]

TYPES={
 'root':('选择文件夹','Choose folder',''),
 'skel':('选择骨架','Choose skeleton','*.skel;*.json'),
 'candidate':('选择 ZIP','Choose ZIP','*.zip'),
 'picture':('选择封面','Choose cover','*.png;*.jpg;*.jpeg;*.webp'),
 'sound':('选择语音','Choose audio','*.mp3;*.wav;*.ogg;*.m4a')}
PICK_FOLDERS=0x20
FORCE_FILESYSTEM=0x40
NO_CHANGE_DIR=8
PATH_MUST_EXIST=0x800
FILE_MUST_EXIST=0x1000
DONT_ADD_TO_RECENT=0x2000000
SIGDN_FILESYSPATH=0x80058000
CANCELLED=0x800704C7
CLASS_ID=UUID('dc1c5a9c-e88a-4dde-a5a1-60f82a20aef7').bytes_le
OPEN_DIALOG_ID=UUID('d57c7288-d4ad-4768-be02-9d969532d960').bytes_le
ole=ct.WinDLL('ole32')
ole.CoInitializeEx.argtypes=[Ptr,DWORD]
ole.CoCreateInstance.argtypes=[ct.c_char_p,Ptr,DWORD,ct.c_char_p,ct.POINTER(Ptr)]
ole.CoTaskMemFree.argtypes=[Ptr]
ole.CoTaskMemFree.restype=ole.CoUninitialize.restype=None

def checked(hr):
    if hr<0:raise OSError('Windows file dialog · HRESULT 0x%08X'%(hr&0xffffffff))

def call(obj,index,*args):
    vt=ct.cast(obj,ct.POINTER(ct.POINTER(Ptr))).contents
    method=ct.WINFUNCTYPE(wt.LONG,Ptr,*(kind for kind,val in args))(vt[index])
    return method(obj,*(val for kind,val in args))

def release(obj):
    if obj.value:call(obj,2)

@contextmanager
def configured(kind,english):
    zh,en,pattern=TYPES[kind]
    checked(ole.CoInitializeEx(None,2))
    dialog=Ptr()
    try:
        checked(ole.CoCreateInstance(CLASS_ID,None,1,OPEN_DIALOG_ID,ct.byref(dialog)))
        current=DWORD()
        checked(call(dialog,10,(Ptr,ct.byref(current))))
        flags=current.value|NO_CHANGE_DIR|FORCE_FILESYSTEM|PATH_MUST_EXIST|DONT_ADD_TO_RECENT
        flags|=PICK_FOLDERS if kind=='root' else FILE_MUST_EXIST
        checked(call(dialog,9,(DWORD,flags)))
        checked(call(dialog,17,(Wide,(en if english else zh)+' · BD2pineViewer')))
        if pattern:
            filt=Filter('Resources' if english else '资源文件',pattern)
            checked(call(dialog,4,(DWORD,1),(Ptr,ct.byref(filt))))
        yield dialog
    finally:
        release(dialog)
        ole.CoUninitialize()

def get_path(item):
    name=Ptr()
    checked(call(item,5,(DWORD,SIGDN_FILESYSPATH),(Ptr,ct.byref(name))))
    try:return ct.wstring_at(name)
    finally:ole.CoTaskMemFree(name)

def choose(kind,english,owner=None):
    with configured(kind,english) as dialog:
        hr=call(dialog,3,(wt.HWND,owner))
        if hr&0xffffffff==CANCELLED:return ''
        checked(hr)
        item=Ptr()
        try:
            checked(call(dialog,20,(Ptr,ct.byref(item))))
            return get_path(item)
        finally:release(item)

