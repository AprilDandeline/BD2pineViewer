'use strict'
// Curated paths are opt-in by the loaded skeleton, never by the display name or folder.
const DatingAuthor=(()=>{
  const codes={1:'-2c1c662b3938cddc',3:'5ff47a5f-15ac5a69',4:'4edd8047-6098868',5:'-197f0bb456ecb5bd',
    6:'-44bcc07-26993c7b',7:'-1e4caa02458ed34b',8:'5cf34fb6-44d89d1d',9:'-6c1ae506bb8c1db',11:'-751606cd688340fc',17:'atmks2pgLw0'}
  const checks={1:['mix1_16_1',2,'case2_3_7_1'],3:['mix1_16_2',2.2,'idle2bal'],4:['mix2_15_5',29.133,'Insert_01'],
    5:['mix2_8_1',18.133,'mix2_7_1bak'],6:['mix6_4_1',35.5,'loop_2'],7:['mix2_14_1',29.133,'mix1_7_2'],
    8:['mix3_8_1',16,'mix3_5_3'],9:['mix1_7_1',5.067,'mix1_36_2'],11:['mix4_21_1',17.9,'mix4_6_4'],17:['mix2_5_1',266.667,'mix2_7_2']}
  function detect(c){
    if(!c.adaptive)return 0
    if(c.id===23&&c.source.program?.middle)return 23
    if(c.stage>=1000)return 0
    const id=c.id,t=checks[id]
    if(!t)return 0
    const d=c.source.model.data
    return (codes[id]===d.hash || (Math.abs(c.clip(t[0])?.duration-t[1])<.004&&c.clip(t[2]))) ? id:0
  }
  function patch(c,g){
    c.profile=detect(c)
    const find=num=>g.pts.find(p=>p.num===num&&!p.tool&&!p.manual&&!p.author)
    if(c.profile===6&&c.stage===6){
      // A real menu lives above the usual idle bounds. Check its slots, keep
      // parked points and the original stage on the standard hit test.
      const menu=find(25)
      if(menu&&['normal','standicon','standicon2','suspendicon'].every(n=>c.sk.data.findSlot(n))&&
        ['mix6_25_1','mix6_21_1','mix6_3_1'].every(n=>c.clip(n)?.duration)){
        g.wilMenu=true
        menu.menuIcon=true
        for(const [i,n] of [25,33,21,3].entries()){
          const q=find(n)
          if(q)q.menuRow=i
        }
        for(const n of [4,8,23,24]){
          const q=find(n)
          if(q)q.specialTap=true
        }
        const labels={
          3:['背面便当 · 切入','Suspended · intro'],4:['背面便当 · 长段','Suspended · main'],
          5:['左侧入口','Left'],6:['双侧联动','Both sides'],7:['右侧入口','Right'],
          8:['背面便当 · 收尾','Suspended · ending'],10:['特写','Close-up'],
          11:['左腿','Left leg'],12:['左腿接续','Left follow-up'],13:['右腿','Right leg'],14:['右腿接续','Right follow-up'],
          15:['开腿入口','Open pose'],16:['开腿接续','Open follow-up'],17:['常规主线','Main route'],
          18:['主线加速','Main follow-up'],19:['主线结局','Main ending'],20:['分支结局','Alt ending'],
          21:['站立后背 · 切入','Standing · intro'],22:['颈部','Neck'],23:['站立后背 · 长段','Standing · main'],
          24:['站立后背 · 收尾','Standing · ending'],25:['姿势菜单','Pose menu'],26:['双侧追加','Both · extra'],
          27:['左侧分支','Left branch'],28:['左侧手指','Left hand'],29:['双侧分支','Both sides'],
          30:['右侧分支','Right branch'],31:['右侧手指','Right hand'],32:['特写主线','Close-up route'],33:['返回常规','Return']
        }
        for(const [num,names] of Object.entries(labels)){
          const p=find(+num)
          if(p)p.clipLabel=tr(...names)
        }
      }
    }
    if(c.profile===17&&c.stage===2){
      // The replacement spans several minutes. Positions in the rig now drive the follow-ups.
      const a=find(5),b=find(20)
      if(a){delete a.hidden;delete a.cut;delete a.hideOther;delete a.window}
      if(b&&b.mix.every(n=>!(c.clip(n)?.duration>0))&&c.clip(b.stop)?.duration){
        b.mix=[b.stop];delete b.stop;delete b.count
      }
    }
    if(c.profile===11&&c.stage===4){
      const p=find(8)
      if(p&&c.clip(p.stop))p.afterWait=p.stop
    }
    if(c.profile===1&&c.stage===3&&find(5))find(5).slide=true
  }
  // Each step is [point, repeats, seconds after previous clip, variant, tool].
  // Timing hints do not grant a hit: the runtime still checks the actual pose.
  function lessons(c){
    const list=[],R=DatingRules
    if(!c.adaptive||!c.profile)return list
    function add(zh,en,seq,tip='',tipEN=''){
      const parts=[]
      for(const item of seq){
        const [num,hits=1,time=0,ver=0,tool=c.tool]=Array.isArray(item)?item:[item]
        const p=c.pts.find(p=>p.tool===tool&&p.num===num&&!p.manual)
        if(!p)return
        const index=ver?ver-1:p.action?1:0
        const clip=p.target?R.motion(p):p.mix[index]
        if(!c.clip(clip)?.duration)return
        const cycle=hits>1&&!R.rapid(p)
        if(cycle&&p.mix.slice(index,index+hits).length<hits)return
        const s={key:p.key,num,hits,time,clip,index,cycle,tool}
        const verb=p.action?tr('拖 ','Drag '):p.hold?tr('按住 ','Hold '):tr('点 ','Tap ')
        const text=(tool!==c.tool?R.toolName(tool)+' · ':'')+verb+num+(hits>1?' ×'+hits:'')+
          (p.dest?.length?tr(' 入环',' to ring'):'')+(p.hold?' '+p.hold+'s':'')
        parts.push({p,s,text,hits})
      }
      const last=parts.at(-1).p,key='lesson:'+c.profile+':'+c.stage+':'+c.tool+':'+list.length
      const notes=tip?[tr(tip,tipEN)]:[]
      const result=last.target?tr('阶段 ','Stage ')+(last.targetName||last.target):''
      list.push({key,steps:parts,title:parts.map(v=>v.text).join(' → '),result,kind:tr(zh,en),notes,rank:-1,track:true,lesson:true})
    }
    if(c.profile===23){
      if(c.g.label==='stage3_nude'&&[14,101].includes(c.tool)){
        const gate=c.pts.find(p=>p.tool===c.tool&&p.key==='point3_tear_trigger')
        if(gate)add('棒棒糖 → 特别场景','Lollipop → special',
          [[9,1,0,0,0],[10,1,.76,0,0],[25,1,2.84,0,0],[gate.num,1,9.15]],
          '前三步用手 · 画面变化后接金圈','First 3 use Base · follow gold')
      }
      if(c.g.label==='stage4_nude'&&c.tool===102){
        const combo=[1,2,3,4,5].map((n,i)=>{
          const p=c.pts.find(p=>p.tool===102&&p.key==='point4_beads'+n+'_modtool2')
          return [p?.num,1,[0,2.01,6.42,6.22,6.22][i]]
        })
        add('道具 · 五段连招','Tool · 5 part combo',combo,'每段结束后接下一点','Continue at each end pose')
      }
      return list
    }
    switch(c.profile+'.'+c.stage+'.'+c.tool){
      case '1.1.0':
        add('来电小事件','Phone event',[[16,3]],'左侧图标 · 三段','Left icon · 3 parts')
        add('近景互动','Close-up',[2]);break
      case '1.2.0':
        add('换装特写','Close-up',[22]);add('侧边图标','Side icon',[[20,3]]);break
      case '1.3.0':
        add('H 图标 · 五段','H icon · 5 parts',[[23,5]])
        add('腿部入口 · 接续','Leg route',[5,[6,1,.2],[7,1,.45]],'5 号可点或滑动','Tap or slide 5');break
      case '3.1.0':
        add('双箱准备','Both boxes',[[17,2],[16,2,.15],[20,10,.45]],'右箱 → 左箱 → 腹部 · 连点间隔 ≤ 1s','Right → left → center · gap ≤ 1s');break
      case '3.2.0':
        for(const end of [10,11])add('五连点 · 分支 '+end,'Five taps · '+end,[9,[8,5,1.45],[end,1,.15]],'8 号亮起后连点五次','Tap 8 five times when lit');break
      case '4.1.0':
        add('眼罩 → 第二阶段','Mask → stage 2',[7,[24,1,.27],[28,1,.81]],'衣服 → 眼罩 → 衣服','Outfit → mask → outfit')
        add('移除眼罩','Remove mask',[7,[24,1,.27],[25,1,.81]])
        for(const n of [20,21,22])add('果冻 · 清理 '+n,'Jelly · '+n,[19,[n,1,.28]]);break
      case '4.2.0':
        add('访客 · 画框入口','Visitor · picture',[27,[28,1,.34],[16,1,.13],[18,1,6.47],[15,1,4.74]],'两次短窗口，建议开启等候','Two short windows · enable wait')
        add('访客 · 隐藏分支','Visitor · alternate',[17,[22,1,.16],[15,1,.35,5],[29,1,4.25]],'跟随时指定第 5 变体','Variant 5 when guided')
        add('访客 · 常规分支','Visitor · normal',[17,[22,1,.16],[15,1,.35],[22,1,1.5]])
        add('左侧果冻','Left jelly',[5]);add('右侧果冻','Right jelly',[6]);break
      case '5.2.0':
        add('绳索入口 · 四段','Rope · four parts',[10,[11,1,.28],[7,1,3.49],[8,1,6.35],[15,1,.8]],'7、8 号接续较短','Short windows at 7 and 8');break
      case '5.2.3':
        for(const [tool,end] of [[2,31],[1,32]])add('十连点 → 道具 '+tool,'Ten taps → tool '+tool,[[28,10],[29,1,.35],[end,1,.52,0,tool]],'29 后临时切换工具','Guide changes tools after 29')
        add('十连点 → 绳索分支','10 taps → rope',[[28,10],[29,1,.35],[11,1,.52,0,0],[7,1,3.49,0,0],[8,1,6.35,0,0],[15,1,.8,0,0]],'29 后引导临时切回基础工具','Guide switches to Base after 29');break
      case '6.6.0': {
        // XMind describes poses, not IDs. Recheck every edge against this rig,
        // including both routes into the shared finish. Times are comfortable
        // cue points inside the measured windows, not forced timeouts.
        const path=(zh,en,seq,tip='',tipEN='',end=false)=>{
          let prior
          for(const v of seq){
            const n=Array.isArray(v)?v[0]:v
            const p=c.pts.find(p=>!p.tool&&p.num===n&&!p.manual)
            if(!p||!(prior?c.graph?.edges.get(prior)?.has(p.key):c.graph?.idle.has(p.key)))return
            prior=p.mix[p.action?1:0]
          }
          const before=list.length
          add(zh,en,seq,tip,tipEN)
          if(end&&list.length>before)list.at(-1).endHint=tr('不再操作，等待自然收尾','Wait for the clip to finish')
        }
        const main=[15,[16,1,.7],[17,1,1.35]],close=[10,[32,1,.64]]
        const next=[18,1,2.1],finish=[19,1,3.6],alt=[20,1,7.2]
        const fork=[next,finish,alt]
        if(c.g.wilMenu){
          path('站立后背 · 连招','Standing · combo',[25,[21,1,.46],[23,1,2.2],[24,1,4.4]],
            '25 打开菜单，选中间图标','Menu 25 · middle icon')
          path('背面便当 · 连招','Suspended · combo',[25,[3,1,.46],[4,1,.91],[8,1,4.4]],
            '25 打开菜单，选下方图标','Menu 25 · lower icon')
          path('姿势菜单 · 返回常规','Menu · return',[25,[33,1,.46]],'上方图标','Upper icon')
        }
        path('开腿 · 主线结局','Open · main ending',[...main,next,finish],'19 后等播完','Let 19 finish',true)
        path('开腿 · 分支结局','Open · alt ending',[...main,...fork],'19 后约 7 秒接 20','20 about 7 s into 19')
        path('特写 · 主线结局','Close-up · main ending',[...close,next,finish],'先拖 10 再松开','Drag and release 10',true)
        path('特写 · 分支结局','Close-up · alt ending',[...close,...fork],'19 后约 7 秒接 20','20 about 7 s into 19')
        for(const [zh,en,seq] of [['开腿','Open',main],['特写','Close-up',close],['加速','Follow-up',[...main,next]]]){
          path(zh+' · 自然收尾',en+' · idle ending',seq,'导图标约 10 秒不操作，实际等播完','Map: ~10 s idle · let clip finish',true)
        }
        for(const [side,en,n,finger] of [['左','Left',27,28],['右','Right',30,31]]){
          const start=[15,[n,1,.66]]
          path(side+'侧 → 双侧 · 长线',en+' → both · full',[...start,[29,1,.65],[32,1,.65],...fork])
          path(side+'侧 → 手指 · 接回主线',en+' → hand · main',[...start,[finger,1,.65],[16,1,.75],[17,1,1.35],next,finish])
          path(side+'侧 → 16 · 接回主线',en+' → 16 · main',[...start,[16,1,.65],[17,1,1.35],next,finish])
        }
        path('左侧 → 双侧','Left → both',[5,[6,1,.64]])
        path('右侧 → 双侧','Right → both',[7,[6,1,.64]])
        path('颈部接续','Neck follow-up',[5,[22,1,.72]],'本骨架由 5 开启 22','This rig enables 22 from 5')
        path('双侧追加 · 26','Extra · 26',[5,[6,1,.64],[26,1,.68]],'骨架额外接续','Extra rig branch')
        path('左腿 · 两段','Left leg',[11,[12,1,.83]])
        path('右腿 · 两段','Right leg',[13,[14,1,.83]])
        path('手指 · 单独拖动','Hand · drag',[1])
        path('耳侧 · 单独点按','Ear · tap',[2])
        path('腹部 · 单独拖动','Center · drag',[9])
        break
      }
      case '7.1.0':
        add('泳衣 · 进入与返回','Swimwear · enter and exit',[7,[2,1,2.95]],'7 号第 1 变体','Variant 1 of 7')
        for(const n of [12,13])add('小事件 · 拖动 '+n,'Mini event · drag '+n,[7,[n,1,3.04]])
        add('毛巾 · 左侧','Towel · left',[11]);add('毛巾 · 右侧','Towel · right',[9]);break
      case '7.2.0':
        add('腹部入口 · 长线','Center · long route',[10,[14,1,.2],[15,1,1.36]],'10 → 14 → 15','10 → 14 → 15')
        add('腹部入口 · 拖动','Center · drag',[10,[6,1,.75]])
        add('腹部入口 · 冰棍','Center · ice pop',[10,[23,1,.55,0,5]],'引导临时使用 tool5','Guide uses tool5')
        add('另一入口','Alternate start',[5,[14,1,.15],[15,1,1.4]]);break
      case '8.1.11':
        for(const [t,n] of [[0,27],[2,29]])add(t?'下方涂油 → 工具':'下方涂油 → 手部',t?'Oil → tool':'Oil → hand',[12,[n,1,.47,0,t]],'引导临时切换工具','Guide switches tools');break
      case '8.3.0':
        for(const m of [8,9])for(const n of [10,11])add('特写 · 模式 '+m+' / 结局 '+n,'Close-up '+m+' / '+n,[5,[m,1,1.8],[n,1,m===8?4.36:4.16]],'作者第二阶段 · 等约 4 秒','Author phase 2 · wait ~4s');break
      case '9.1.0':
        add('牛铃 → 奶罐猜谜','Bell → jar quiz',[7,[32,1,2.36],[29,1,2.07],[36,1,4.9],[37,1,9.9]],'中间罐 · 正确分支','Center jar · correct branch')
        add('牛铃 → 拍照','Bell → photo',[7,[32,1,2.36],[10,7,2.39],[38,1,.23],[33,1,4.03]])
        add('牛铃 → 返回','Bell → return',[7,[32,1,2.36],[18,1,2.39]]);break
      case '9.2.0':
        add('左罐 → 拉出','Left jar → pull',[15,[13,1,4.61]],'松手窗口很短','Short window')
        add('两次点按 → 奶牛工具','Two taps → cow tool',[10,[11,1,.57],[16,24,.44,0,10]],'引导临时使用 tool10','Guide uses tool10');break
      case '11.3.0':
        add('骑乘 · 左侧入口','Riding · left',[4,[6,1,.48],[15,1,2.25],[16,1,.21],[19,1,.6],[21,1,2.74],[20,1,1.6]])
        add('骑乘 · 另一侧','Riding · other side',[4,[6,1,.48],[18,1,2.22]]);break
      case '11.4.0':
        add('正面 · 拖动加速','Front · drag',[8,[21,1,1.16],[23,1,1.65],[6,1,1.55],[22,1,.75]],'先点 8，等 1 秒','Tap 8 then wait 1s')
        add('正面 · 直接接续','Front · direct',[8,[21,1,1.16],[23,1,1.65],[22,1,1.86]])
        add('床侧返回','Bedside return',[8,[7,1,2.65]]);break
      case '17.1.0':
        add('漫画 · 第三格','Comic · panel 3',[16,[19,1,.32],[24,1,3.94]])
        for(const n of [17,18])add('漫画 · 第'+(n-16)+'格','Comic · panel '+(n-16),[16,[n,1,.33]]);break
      case '17.2.0':
        add('摄像头 · 主线','Webcam · main',[2,[5,1,4.1],[8,1,.55],[9,1,1.25],[10,1,1.93]],'等待画面切换后再接','Wait for scene change')
        add('摄像头 · 侧线','Webcam · side',[2,[5,1,4.1],[6,1,.6],[7,1,.8]])
        add('摄像头 · 道具 A','Webcam · prop A',[2,[26,1,4.33],[22,1,1.78]])
        add('摄像头 · 道具 B','Webcam · prop B',[2,[26,1,4.33],[23,1,1.78]])
        add('电脑屏幕 → 漫画','Screen → comic',[18,[21,1,.47],[20,1,14.65]],'空动作改接有效收尾','Uses active ending')
        add('摄像头 · 返回','Webcam · exit',[2,[5,1,4.1],[7,1,.45]]);break
    }
    return list
  }

  function select(c,row){
    c.focus=row?.key||''
    c.lesson=row?{row,i:0,n:0}:null
    c.waitingStep=false
    if(row){
      const ix=row.steps.findLastIndex(t=>t.p.tool===c.tool&&c.live(t.p)&&c.available(t.p))
      if(ix>0&&!row.lesson)c.lesson.i=ix
      if(row.lesson&&c.lesson.i===0)c.counters.delete(row.steps[0].p.key)
      if(!row.lesson){
        const start=current(c)?.p
        if(start&&DatingRules.rapid(start)&&!c.playing)c.counters.delete(start.key)
      }
    }
  }
  function current(c){return c.lesson?.row.steps[c.lesson.i]}
  function tool(c){return current(c)?.p.tool??c.tool}
  function pinned(c,p,r){
    const g=c.lesson,t=current(c)
    if(!t||t.p.key!==p.key||t.p.tool!==p.tool||r.target)return
    if(DatingRules.rapid(p))return
    const use=t.s.cycle?p.mix[t.s.index+g.n]:t.s.clip
    if(use&&c.clip(use)&&p.mix.includes(use)&&!p.mix.includes(c.variant))r.clip=use
  }
  function advance(c,p,r){
    const g=c.lesson,t=current(c)
    if(!t||t.p.key!==p.key||t.p.tool!==p.tool)return
    g.n=DatingRules.rapid(p)?r.hits:g.n+1
    if(g.n>=t.hits){g.i++;g.n=0}
    c.waitingStep=false
  }
  function nextReady(c){
    const g=c.lesson,t=current(c),a=c.playing
    if(!g||!t||!a||!g.i||g.n||a.lock||a.sample||a.loop||a.scrub)return false
    if(a.point?.key!==g.row.steps[g.i-1].p.key)return false
    return ready(c,t)&&c.live(t.p)&&c.available(t.p)
  }
  function ready(c,t=current(c)){
    if(!t||!c.lesson.i||c.lesson.n)return true
    const prev=c.lesson.row.steps[c.lesson.i-1].p
    if(c.playing?.point?.key!==prev.key)return true
    return (c.playing.offset||0)+c.playing.entry.trackTime+.002>=(t.s.time||0)
  }
  function recover(c){
    const g=c.lesson
    if(!g||c.playing)return
    const t=current(c)
    if(!t||!c.live(t.p)||t.p.tool!==c.tool){
      g.i=0;g.n=0;c.waitingStep=false
    }
  }
  return {patch,lessons,select,current,tool,pinned,advance,ready,nextReady,recover}
})()
