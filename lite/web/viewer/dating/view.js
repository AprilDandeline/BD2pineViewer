'use strict'
// Keep one camera per open date. The Unity interaction canvas is 4096 square.
// A Spine setup bound also contains parked markers, masks and unused poses, so
// measure coverage of the actual idle instead of fitting the skeleton's AABB.
const DatingView=(()=>{
  const store=new WeakMap(),N=384,span=6144,unit=span/N
  const clamp=(x,lo,hi)=>lo>hi?(lo+hi)/2:Math.max(lo,Math.min(hi,x))
  const anchor=id=>({14:-200,20:-150,21:-250})[id]||0
  // Some releases surround the art with opaque black panels. Detect only
  // panels spanning an axis outside the centre, never the central shade layer.
  function margins(sk,lib){
    const q={l:-Infinity,r:Infinity,b:-Infinity,t:Infinity}
    for(const slot of sk.drawOrder){
      const a=slot.getAttachment()
      if(!a?.region||!slot.bone.active||slot.color.a*a.color.a<.85)continue
      if(!/(?:^|[ _|])(?:black|bk|mask|blk)(?:[_ \d|]|$)/i.test(slot.data.name+'|'+a.name))continue
      let v
      if(a instanceof lib.RegionAttachment){
        v=new Float32Array(8);a.computeWorldVertices(slot,v,0,2)
      }else if(a instanceof lib.MeshAttachment){
        v=new Float32Array(a.worldVerticesLength);a.computeWorldVertices(slot,0,v.length,v,0,2)
      }else continue
      let l=Infinity,b=l,r=-l,t=r
      for(let i=0;i<v.length;i+=2){
        l=Math.min(l,v[i]);r=Math.max(r,v[i]);b=Math.min(b,v[i+1]);t=Math.max(t,v[i+1])
      }
      if(b<-900&&t>900){
        if(r<-650&&l<-2800)q.l=Math.max(q.l,r+24)
        if(l>650&&r>2800)q.r=Math.min(q.r,l-24)
      }
      if(l<-900&&r>900){
        if(t<-650&&b<-2800)q.b=Math.max(q.b,t+24)
        if(b>650&&t>2800)q.t=Math.min(q.t,b-24)
      }
    }
    return q
  }
  function measure(pixels,cy,edges){
    // Discard flat black connected to the outside. Dark interior details stay.
    const queue=new Int32Array(N*N)
    let count=0
    function mark(k){
      const j=4*k
      if(pixels[j+3]===0||Math.max(pixels[j],pixels[j+1],pixels[j+2])>4)return
      pixels[j+3]=0;queue[count++]=k
    }
    for(let j=0;j<N;j++){mark(j);mark(N*(N-1)+j);mark(j*N);mark(j*N+N-1)}
    for(let i=0;i<count;i++){
      const k=queue[i],x=k%N
      if(x>0)mark(k-1)
      if(x<N-1)mark(k+1)
      if(k>=N)mark(k-N)
      if(k<N*(N-1))mark(k+N)
    }

    const heights=new Int32Array(N+1),stack=new Int32Array(N+1)
    const x0=N/2,y0=Math.round(x0+cy/unit)
    let best=0,result
    // Largest filled rectangle containing the game anchor. Works with split
    // backdrops and irregular meshes without guessing their slot names.
    for(let y=0;y<N;y++){
      let top=0
      for(let x=0;x<=N;x++){
        if(x<N)heights[x]=pixels[(y*N+x)*4+3]>=224?heights[x]+1:0
        while(top&&heights[stack[top-1]]>heights[x]){
          const h=heights[stack[--top]],l=top?stack[top-1]+1:0,b=y-h+1
          if(l>x0||b>y0||x<x0||y<y0||x-l<65||h<65)continue
          const score=(x-l)*h
          if(score<=best)continue
          best=score
          const pad=3
          result={l:(l+pad-x0)*unit,r:(x-pad-x0)*unit,b:(b+pad-x0)*unit,t:(y+1-pad-x0)*unit}
        }
        stack[top++]=x
      }
    }
    if(!result)return
    return {l:Math.max(edges.l,result.l),r:Math.min(edges.r,result.r),
      b:Math.max(edges.b,result.b),t:Math.min(edges.t,result.t)}
  }
  function sample(c){
    const {renderer,ctx,lib,data,pma}=c.source.model,gl=ctx.gl
    const original=gl.getParameter(gl.FRAMEBUFFER_BINDING),viewport=gl.getParameter(gl.VIEWPORT)
    const texture=gl.getParameter(gl.TEXTURE_BINDING_2D),clear=gl.getParameter(gl.COLOR_CLEAR_VALUE)
    const buffer=gl.createFramebuffer(),color=gl.createTexture()
    try{
      const pose=new lib.Skeleton(data)
      if(c.skin)pose.setSkinByName(c.skin)
      pose.setToSetupPose()
      const state=SpineRuntime.newState(lib,data)
      state.setAnimation(0,c.g.idle,true)
      state.apply(pose)
      SpineRuntime.updateWorld({skel:pose,lib},0,true)
      gl.bindTexture(gl.TEXTURE_2D,color)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,N,N,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      gl.bindFramebuffer(gl.FRAMEBUFFER,buffer)
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0)
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return
      gl.bindTexture(gl.TEXTURE_2D,null)
      gl.viewport(0,0,N,N)
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)
      const camera=renderer.camera
      camera.setViewport(N,N);camera.zoom=unit
      camera.position.x=camera.position.y=0
      camera.update()
      renderer.begin();renderer.drawSkeleton(pose,pma);renderer.end()
      const rgba=new Uint8Array(N*N*4)
      gl.readPixels(0,0,N,N,gl.RGBA,gl.UNSIGNED_BYTE,rgba)
      const edges=margins(pose,lib),q=measure(rgba.slice(),anchor(c.id),edges)
      if(!q||q.r-q.l<512||q.t-q.b<512)return
      palettes.set(q,edgePalette(rgba,q,edges))
      return q
    }finally{
      gl.bindFramebuffer(gl.FRAMEBUFFER,original)
      gl.bindTexture(gl.TEXTURE_2D,texture)
      gl.viewport(...viewport);gl.clearColor(...clear)
      gl.deleteFramebuffer(buffer);gl.deleteTexture(color)
    }
  }
  function bounds(c,frame){
    const data=c.source.model.data
    let cache=store.get(data)
    if(!cache){cache=new Map();store.set(data,cache)}
    const key=JSON.stringify([c.g.idle,c.skin])
    if(!cache.has(key)){
      let box
      try{box=sample(c)}catch(e){console.warn('Background measurement failed',e.message)}
      const [x,y,w,h]=frame
      const [pw,ph]=framing[c.id]||[w,h],cy=framing[c.id]?anchor(c.id):y
      cache.set(key,box||{l:x-pw/2,r:x+pw/2,b:cy-ph/2,t:cy+ph/2,fallback:true})
    }
    return cache.get(key)
  }
  // Parent size, scale, offsets and SkeletonGraphic Y for the 24 Unity dates.
  const framing={
    1:[3350,3800,0.5,0,-300,0],
    2:[4260,3130,0.5,0,-100,0],
    3:[2425,2865,0.5,0,0,0],
    4:[3050,3100,0.5,0,0,0],
    5:[3050,3100,0.5,0,100,0],
    6:[3500,5000,0.4,-50,-300,0],
    7:[1800,2000,0.5,0,0,0],
    8:[4800,4500,0.5,0,0,0],
    9:[2850,3500,0.5,0,0,0],
    10:[3000,4000,0.5,0,0,0],
    11:[4000,4500,0.4,0,0,0],
    12:[3500,3700,0.5,0,0,0],
    13:[4000,3000,0.5,0,0,0],
    14:[8000,5600,0.3,0,0,200],
    15:[3000,2600,0.5,0,0,0],
    16:[3000,3000,0.41,0,50,0],
    17:[4000,4500,0.4,0,0,0],
    18:[4000,5500,0.25,0,0,0],
    19:[4000,4000,0.3,0,0,0],
    20:[3000,3000,0.31,0,0,150],
    21:[4000,3500,0.45,0,0,250],
    22:[3400,3400,0.45,0,0,0],
    23:[3000,3000,0.45,0,0,0],
    24:[3000,3000,0.45,0,0,0]
  }
  function create(id,frame){
    const [x,y,w,h]=frame
    const [pw,ph,scale,px,py,gy]=framing[id]||[w,h,1600/Math.max(w,h),0,0,0]
    const homeX=framing[id]?-px/scale:x,homeY=framing[id]?-py/scale-gy:y
    return {id,frame,pw,ph,scale,homeX,homeY,dx:homeX,dy:homeY,zoom:1,x:homeX,y:homeY,z:1,s:1}
  }
  function layout(cam,w,h){
    if(!cam?.box||!(w>0&&h>0))return
    // Use the initial reference for a whole date. Switching stage, variant,
    // skin or file must not change the physical scale chosen by the user.
    const q=cam.homeBox||=cam.box
    const bw=q.r-q.l,bh=q.t-q.b
    const game=Math.max(w,h)*cam.scale/1600
    const fit=Math.min(w/bw,h/bh),cover=Math.max(w/bw,h/bh)
    const base=clamp(Math.max(game,Math.min(.78*cover,1.92*fit)),.94*fit,2*fit)
    cam.min=.5;cam.max=6
    cam.z=clamp(cam.zoom,cam.min,cam.max)
    cam.s=base*cam.z
    if(!cam.moved){
      const axis=(goal,l,r,half)=>{
        const center=(l+r)*.5,room=Math.abs((r-l)*.5-half)+.045*(r-l)
        return clamp(goal,center-room,center+room)
      }
      cam.dx=axis(cam.homeX,q.l,q.r,w/(2*cam.s))
      cam.dy=axis(cam.homeY,q.b,q.t,h/(2*cam.s))
    }
    // Only limit the centre. All four art edges can be reached at every zoom.
    const a=cam.box
    cam.x=clamp(cam.dx,Math.min(a.l,cam.pin?.x??0),Math.max(a.r,cam.pin?.x??0))
    cam.y=clamp(cam.dy,Math.min(a.b,cam.pin?.y??0),Math.max(a.t,cam.pin?.y??0))
  }
  function zoom(cam,w,h,x,y,factor){
    if(!(cam?.s>0&&w&&h&&factor>0))return
    const old=cam.s,ox=cam.x,oy=cam.y
    cam.moved=true
    cam.zoom=clamp(cam.z*factor,cam.min,cam.max)
    layout(cam,w,h)
    cam.dx=ox+(x-w/2)*(1/old-1/cam.s)
    cam.dy=oy-(y-h/2)*(1/old-1/cam.s)
    layout(cam,w,h)
    cam.dx=cam.x;cam.dy=cam.y
  }
  // Cache four low-frequency colour profiles from the idle edge strips.
  // Never reflect or repeat sprites. There is no per-frame GPU readback.
  const palettes=new WeakMap()
  function edgePalette(rgba,q,edges,deep=false){
    const depth=deep?40:10,L=32,profiles=[],out={profiles,clip:[]}
    const rect=[q.l,q.r,q.t,q.b],limits=[edges.l,edges.r,edges.t,edges.b]
    const px=n=>Math.round(N*.5+n/unit)
    let sum=[0,0,0],n=0
    for(let side=0;side<4;side++){
      const vertical=side<2,arr=[]
      const edge=px(rect[side]),sign=side===0||side===3?1:-1
      const start=px(vertical?q.t:q.l),end=px(vertical?q.b:q.r)
      let black=0,seen=0
      for(let i=0;i<L;i++){
        const center=Math.round(start+(end-start)*(i+.5)/L)
        const col=[0,0,0];let amount=0
        for(let u=-7;u<=7;u++)for(let v=-8;v<=depth;v++){
          const a=edge+v*sign,b=center+u
          if(a<0||b<0||a>=N||b>=N)continue
          const k=4*(vertical?b*N+a:a*N+b)
          const brightness=Math.max(rgba[k],rgba[k+1],rgba[k+2])
          if(v===-7&&rgba[k+3]>=230){seen++;if(brightness<=4)black++}
          if(v<0||rgba[k+3]<200||brightness<=(deep?12:4))continue
          const weight=(8-Math.abs(u))*(depth+2-v)
          for(let j=0;j<3;j++)col[j]+=rgba[k+j]*weight
          amount+=weight
        }
        if(amount){
          for(let j=0;j<3;j++){col[j]/=amount;sum[j]+=col[j]}
          n++
        }
        arr.push(amount?col:null)
      }
      profiles.push(arr)
      const cap=limits[side]
      out.clip.push(Number.isFinite(cap)?cap:seen>L*8&&black>.94*seen?rect[side]:null)
    }
    // Some rigs start with a nearly black frame or an unusually wide dark mat.
    // Reach further in only when all four sides have very little colour.
    if(!deep&&(!n||Math.max(...sum)/n<15))return edgePalette(rgba,q,edges,true)
    out.avg=n?sum.map(v=>v/n):[20,22,26]
    return out
  }
  function layer(back,front){
    const ctx=back.getContext('2d',{alpha:false})
    let last='',prior
    function clear(){
      back.hidden=true
      front.style.maskImage='';front.style.maskComposite=''
      prior=null;last=''
    }
    function draw(cam,w,h,on){
      if(!on){if(prior)clear();return}
      const q=cam.box,key=[w,h,cam.s,cam.x,cam.y].join('/')
      if(prior===q&&last===key)return
      prior=q;last=key
      const pal=palettes.get(q)
      const sx=x=>w*.5+(x-cam.x)*cam.s,sy=y=>h*.5-(y-cam.y)*cam.s
      // Feather only detected black borders, not a normal transparent edge.
      const masks=[]
      if(pal)pal.clip.forEach((edge,i)=>{
        if(edge==null)return
        const len=i<2?w:h,pos=(i<2?sx:sy)(edge)
        const dist=i%2?len-pos:pos
        if(dist<-22)return
        const dir=['right','left','bottom','top'][i]
        masks.push('linear-gradient(to '+dir+',transparent '+dist+'px,#000 '+(dist+20)+'px)')
      })
      front.style.maskImage=masks.join(',')||'none'
      front.style.maskComposite='intersect'
      back.hidden=false
      const W=Math.min(176,Math.max(2,Math.round(w/7))),H=Math.min(176,Math.max(2,Math.round(h/7)))
      if(back.width!==W)back.width=W
      if(back.height!==H)back.height=H
      if(!pal){ctx.fillStyle='#2a3037';ctx.fillRect(0,0,W,H);return}
      const data=ctx.createImageData(W,H),pixels=data.data
      const {profiles,avg}=pal
      const dx=sx(q.r)-sx(q.l),dy=sy(q.b)-sy(q.t),left=sx(q.l),top=sy(q.t)
      // Blend the nearest sides around each corner and gradually lose detail.
      function profile(side,t,j){
        const a=profiles[side],p=clamp(t*a.length-.5,0,a.length-1),i=p|0
        const l=(a[i]||avg)[j],r=(a[i+1]||avg)[j]
        return l+(r-l)*(p-i)
      }
      for(let iy=0,k=0;iy<H;iy++){
        const v=((iy+.5)*h/H-top)/dy,vy=Math.min(v,1-v),sideY=v<.5?2:3
        for(let ix=0;ix<W;ix++){
          const u=((ix+.5)*w/W-left)/dx,ux=Math.min(u,1-u),sideX=u<.5?0:1
          const a=Math.max(0,-ux),b=Math.max(0,-vy),dist=Math.sqrt(a*a+b*b)
          const horizontal=clamp(.5+(vy-ux)/(.12+dist*2),0,1)
          const fade=1/(1+dist*3),dark=1-.42*(1-fade)
          for(let j=0;j<3;j++){
            const color=profile(sideX,v,j)*horizontal+profile(sideY,u,j)*(1-horizontal)
            pixels[k++]=(avg[j]+(color-avg[j])*fade)*dark
          }
          pixels[k++]=255
        }
      }
      ctx.putImageData(data,0,0)
    }
    return {draw,clear}
  }
  return {create,bounds,layout,zoom,layer}
})()
