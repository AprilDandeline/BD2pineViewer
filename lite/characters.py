"""Editable data lives beside the executable, never under _MEIPASS."""
from pathlib import Path
import csv,json,re,os

CSV_NAME='BD2 Characters - Characters.csv'
def read_names(path):
    if path.stat().st_size>12*1024*1024:raise ValueError('CSV exceeds 12 MiB')
    names={};actor=zh=''
    with path.open(encoding='utf-8-sig',newline='') as fh:
        reader=csv.DictReader(fh,strict=True)
        reader.fieldnames=[k.strip().upper() for k in reader.fieldnames or []]
        if not {'CHARACTER','ID','COSTUME'}.issubset(reader.fieldnames):
            raise ValueError('Required headers: CHARACTER,ID,COSTUME')
        for row in reader:
            def field(k):return (row.get(k) or '').strip()
            if field('CHARACTER'):
                actor=field('CHARACTER');zh=''
            if field('CHARACTER_ZH'):zh=field('CHARACTER_ZH')
            key=field('ID').casefold().removeprefix('cutscene_')
            if not key:continue
            if not re.fullmatch(r'[\w-]{1,160}',key) or key in names or not actor:
                raise ValueError('CSV line %d · missing name, invalid or duplicate ID'%reader.line_num)
            names[key]=[actor,field('COSTUME'),zh,field('COSTUME_ZH')]
    if not names:raise ValueError('Empty CSV')
    return names

def tables(home):
    path=home/'Catalog'/'metadata.json'
    metadata=json.loads(path.read_text('utf-8-sig')) if path.is_file() else {}
    if not isinstance(metadata,dict):raise ValueError('metadata.json')
    out={k:metadata.get(k,{}) for k in ['db','alias','dates','headAlias']}
    for k,obj in out.items():
        if not isinstance(obj,dict):raise ValueError('metadata.json · '+k)
        for code,v in obj.items():
            if not re.fullmatch(r'[\w-]+',code):raise ValueError('Invalid catalog key')
            if k=='db':
                if not isinstance(v,list) or len(v)<6 or not all(isinstance(s,str) for s in v):
                    raise ValueError('Invalid costume data · '+code)
            elif not isinstance(v,str) or not re.fullmatch(r'char\d{6}',v):raise ValueError('Invalid costume ID')
    for key in ('portraits','heads'):
        img=home/'Catalog'/key
        out[key]=sorted(p.stem for p in img.glob('char*.webp') if re.fullmatch(r'char\d{6}',p.stem))
    return out

class Catalog:
    def __init__(self,home):
        self.home=Path(home)
        self.names={};self.lookup_text={}
        self.data={'db':{},'alias':{},'dates':{},'headAlias':{},'heads':[],'portraits':[]}
        self.warning=''
        self.reload()
    def reload(self):
        # Atomically replace each validated set. Invalid edits cannot clear a working mapping.
        warnings=[]
        try:names=read_names(self.home/CSV_NAME)
        except (OSError,ValueError,csv.Error) as e:
            names=self.names
            warnings.append('CSV · '+('file not found' if isinstance(e,FileNotFoundError) else str(e)))
        try:data=tables(self.home)
        except (OSError,ValueError,TypeError) as e:
            self.warning='metadata.json · '+str(e)
            return
        for k,(actor,cost,zh,zcost) in names.items():
            if not re.fullmatch(r'char\d{6}',k):continue
            cid=data['alias'].get(k,k)
            v=data['db'].setdefault(cid,['','','','','',''])
            v[2]=actor;v[3]=cost
            # A Chinese name in the primary CSV can override the local translation too.
            v[0]=zh or (actor if re.search('[一-鿿]',actor) else v[0]) or actor
            v[1]=zcost or (cost if re.search('[一-鿿]',cost) else v[1]) or cost
        self.names,self.data=names,data
        self.lookup_text={k:' '.join(row) for k,row in names.items()}
        self.warning=' / '.join(warnings)
    def describe(self):
        return dict(self.data,csvCount=len(self.names),csvWarning=self.warning,csvName=CSV_NAME)
    def label(self,names):
        for name in names:
            raw=name.lower().removeprefix('cutscene_')
            for k in (raw,re.sub(r'(_a|_\d+)+$','',raw)):
                if k in self.names:return self.names[k]
        return ['','','','']
    def lookup(self,n):
        m=re.match(r'(?:cutscene_)?(char\d{6}|illust_dating\d+|npc[\w]+|illust_talk\d+)',n.lower())
        if not m:return ''
        k=m[1]
        return self.data['dates'].get(k,self.data['alias'].get(k,k))

