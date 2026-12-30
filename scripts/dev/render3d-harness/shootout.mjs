import {chromium} from 'playwright-core'
import {writeFileSync,mkdirSync} from 'node:fs'
import sharp from 'sharp'
const dir='K:/codex-lab/shootout3d/'
const [tag='before',seed='1']=process.argv.slice(2)
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--mute-audio','--window-position=-4000,-4000','--disable-background-networking']})
try {
const p=await b.newPage({viewport:{width:1280,height:720}})
p.setDefaultTimeout(90000)
p.on('pageerror',e=>console.error(e.message.slice(0,300)))
await p.route('**/*',r=>/^http:\/\/localhost:5331\//.test(r.request().url())&&!r.request().url().includes('assets/owner')?r.continue():r.abort())
await p.goto('http://localhost:5331/?shootout'+(tag==='post'?'&checkSkip':'')+'&league=99&homeIdx='+seed+''+(tag==='after'?'&bare':'&hud=0')+'&model=blender&cam='+(tag==='before'||tag==='after'?'broadcast':'director')+'&w=1280&h=720')
await p.waitForFunction(()=>window.__r3d,null,{timeout:180000})
const tries=await p.evaluate(()=>__stream.filter(e=>e.type==='shootoutEnd'))
console.log(tries.map(e=>[e.result,e.playT]),await p.evaluate(()=>__duration))
await p.evaluate(t=>__r3d.seekFraction(t/__duration),tries[0].playT-2)
if(tag==='benches') await p.evaluate(()=>{
  __r3d.updateCamera=function(){this.camera.position.set(0,16,-14);this.camera.fov=40;this.camera.lookAt(0,3,45);this.camera.updateProjectionMatrix()}
})
await p.waitForTimeout(900)
await p.screenshot({path:dir+tag+'.jpg'})
console.log(await p.evaluate(()=>__perf(1500)))
if(tag==='after'){
 await p.evaluate(()=>__r3d.setCamera('helmet'))
 await p.waitForTimeout(450)
 await p.screenshot({path:dir+'helmet-final.jpg'})
}
if(tag==='director') for(const [i,e] of tries.entries()){
 await p.evaluate(t=>__r3d.seekFraction(t/__duration),e.playT-.5)
 await p.waitForTimeout(350)
 await p.screenshot({path:dir+'d'+i+'.jpg'})
}
if(tag==='proof'||tag==='benches'||tag==='post'){
 const sheet=async(name,times)=>{
  const parts=[]
  for(const [i,t] of times.entries()){
   await p.evaluate(t=>__r3d.seekFraction(t/__duration),t)
   await p.waitForTimeout(260)
   const input=await sharp(await p.screenshot()).resize(480,270).jpeg().toBuffer()
   parts.push({input,left:(i%2)*480,top:Math.floor(i/2)*270})
  }
  await sharp({create:{width:960,height:270*Math.ceil(times.length/2),channels:3,background:'black'}}).composite(parts).jpeg({quality:90}).toFile(dir+name+'.jpg')
 }
 if(tag==='benches') await sheet('bench-sheet',[tries[0].playT-2,tries[1].playT-1])
 else {
  const groups=tag==='post'?['post']:['goal','saved','missed','poked','deke','decider']
  for(const kind of groups){
   const e=kind==='decider'?tries.at(-1):tries.find(e=>kind==='deke'?e.deke:e.result===kind)
   if(e)await sheet(kind==='goal'?'made':kind,[-4,-1,-.25,0,.6,1.7].map(d=>d+e.playT))
  }
  if(tag==='post'){
   const saved=await p.evaluateHandle(()=>__r3d.updateCamera)
   await p.evaluate(()=>{__r3d.updateCamera=function(){this.applyPose({px:0,py:16,pz:-24,lx:0,ly:3,lz:45,fov:40})}})
   await sheet('bench-sheet',[tries[0].playT-2,tries[1].playT-1])
   await p.evaluate(fn=>{__r3d.updateCamera=fn},saved)
   for(const cam of ['broadcast','overhead','action','follow','helmet','endzone']){
    await p.evaluate(cam=>__r3d.setCamera(cam),cam)
    await sheet('manual-'+cam,[tries[0].playT-1,tries[1].playT-.25])
   }
  }
  if(tag==='post'){
   await p.evaluate(()=>__r3d.setCamera('director'))
   await p.evaluate(t=>{
    const segment=window.highlightPlan.find(s=>s.fromAbsT<=t && t<s.toAbsT)
    const speed=segment?.speed??1
    if(speed!==1) throw Error('Skipped try in key highlights')
    __r3d.setSpeed(speed)
    __r3d.seekFraction(t/__duration)
   },tries[0].playT-2)
   await p.waitForTimeout(400)
   await p.screenshot({path:dir+'highlights.jpg'})
   await p.screenshot({path:dir+'skip-control.jpg'})
   await p.getByRole('button',{name:'Skip shootout'}).click()
   await p.waitForTimeout(350)
   console.log('skip',await p.evaluate(()=>[__r3d.clockPos,__duration,__r3d.timeline.scoreAt(__duration)]))
   await p.screenshot({path:dir+'skipped.jpg'})
   await p.evaluate(t=>{
    __r3d.seekFraction(t/__duration)
    __r3d.hornLook(__duration)
    __r3d.oneFrame=.05
   },tries.at(-1).playT+2)
   await p.waitForTimeout(180)
   for(let j=0;j<8;j++){
    await p.evaluate(()=>{__r3d.oneFrame=1})
    await p.waitForTimeout(160)
   }
   await p.screenshot({path:dir+'winning-goal.jpg'})
   await p.evaluate(async t=>{
    const flat=await window.shootout2D()
    flat.seekFraction(t/__duration)
   },tries[0].playT-1)
   await p.waitForTimeout(500)
   await p.screenshot({path:dir+'2d.jpg'})
  }
  if(tag==='proof'){
   await sheet('bug-sheet',tries.slice(0,4).map(e=>e.playT+.1))
   console.log('post seed',await p.evaluate(async()=>{
    const {tied}=await import('/@fs/'+location.pathname.slice(1)+'K:/Hockey%20Game/.claude/worktrees/astra-shootout/src/engine/agent/shootoutFixture.ts')
    for(let i=2;i<80;i++)if(tied(i,true).out.stream.some(e=>e.type==='shootoutEnd'&&e.result==='post'))return i
   }))
  }
 }
}
if(tag.startsWith('measure') || tag==='round3'){
 console.log(await p.evaluate(()=>{
  const r=__r3d, gl=r.renderer.getContext()
  const data=new Uint8Array(32*32*4), blank=data.slice()
  const draw=r.drawFrame.bind(r)
  r.drawFrame=()=>{}
  const rows=[]
  for(const take of r.tries){
   r.seekFraction(take.start/__duration)
   let seen=0,total=0,one=0,lance=0,grips=0
   for(let i=0;i<Math.round((take.end.releasePlayT-take.start)*30);i++){
    if(i)r.oneFrame=1/30
    draw(performance.now())
    for(const g of r.gripProbe())if(g.carrying&&!g.swing){grips++;one+=+!!g.oneHand;lance+=+!!g.lance}
    if(i%3)continue
    total++
    const m=r.puckMesh,v=m.position.clone().project(r.camera)
    const x=Math.round((1+v.x)*640)-16,y=Math.round((1+v.y)*360)-16
    if(!m.visible||Math.abs(v.z)>1||x<0||y<0||x>1248||y>688)continue
    const sample=a=>{
     r.renderer.render(r.scene,r.camera)
     gl.readPixels(x,y,32,32,gl.RGBA,gl.UNSIGNED_BYTE,a)
    }
    sample(data)
    m.visible=false
    sample(blank)
    m.visible=true
    for(let j=0;j<1024;j++){
     if(j%32<30 && [0,1,2].every(k=>blank[(j+k)*4]-data[(j+k)*4]>35)){seen++;break}
    }
   }
   rows.push([take.end.deke,take.end.spot,take.end.goalieRead,seen,total,grips,one,lance])
  }
  return rows
 }))
}
if(tag==='round3'){
 await p.reload()
 await p.waitForFunction(()=>window.__r3d,null,{timeout:180000})
 await p.waitForTimeout(900)
}
if(tag==='film'||tag==='round3'||tag==='round5'||tag==='grips5'){
 const path=dir+(tag==='film'?'round2':tag)+'-frames/'
 if(tag!=='grips5')mkdirSync(path,{recursive:true})
 const start=await p.evaluate(()=>__stream.find(e=>e.type==='shootoutStart').playT)
 await p.evaluate(t=>__r3d.seekFraction(t/__duration),start)
 const fps=30
 const n=await p.evaluate(([start,fps])=>{
  const r=__r3d
  window.renderOne=r.drawFrame.bind(r)
  r.drawFrame=()=>{}
  return Math.ceil((__duration-start+12.5)*fps)
 },[start,fps])
 const cut=Math.round((tries.at(-1).playT+1.5-start)*fps)
 const count=185
 const parts=[]
 if(tag==='grips5')await p.evaluate(()=>{__r3d.renderer.render=()=>{}})
 if(tag==='round5')writeFileSync(dir+'round5.json',JSON.stringify({start,tries},null,2))
 for(let i=0;i<n+count;i++){
  const at=await p.evaluate(async ([i,fps,probe,fast])=>{
   const r=__r3d
   const end=__stream.filter(e=>e.type==='shootoutEnd').at(-1)
   const cut=Math.round((end.playT+1.5-__stream.find(e=>e.type==='shootoutStart').playT)*fps)
   if(i===cut){
    r.setReplay(end.playT,{mode:'behindNet',net:end.attack,side:end.from.y<0?-1:1})
    r.seekFraction((end.playT-2.6)/__duration)
    const label=document.body.appendChild(document.createElement('b'))
    label.id='deciding-replay'
    label.style.cssText='position:absolute;bottom:22px;left:24px;background:#071b36;color:white;padding:7px 14px;font:700 13px system-ui'
    label.textContent='REPLAY'
   }
   if(i===cut+185){
    r.setReplay(null)
    r.seekFraction((end.playT+1.5)/__duration)
    document.getElementById('deciding-replay').remove()
   }
   if(i && r.clockPos>__duration-1 && !r.horn)r.hornLook(__duration)
   if(i && i!==cut)r.oneFrame=(i>=cut && i<cut+185?.55:1)/fps
   renderOne(performance.now())
   if(probe && i<cut){
    const stats=window.holds??={samples:0,one:0,lance:0}
    for(const g of r.gripProbe())if(g.carrying&&!g.swing){
     stats.samples++
     stats.one+=+!!g.oneHand
     stats.lance+=+!!g.lance
    }
   }
   if(!fast)await new Promise(requestAnimationFrame)
   return r.clockPos
  },[i,fps,tag==='round5'||tag==='grips5',tag==='grips5'])
  if(tag==='grips5'){
   if(i===cut){console.log('holds',await p.evaluate(()=>window.holds));break}
   continue
  }
  const frame=await p.screenshot({type:'jpeg',quality:88})
  writeFileSync(path+String(i).padStart(5,'0')+'.jpg',frame)
  if(tag==='round5' && i<cut){
   const index=tries.findIndex(e=>Math.round((e.playT-start)*fps)>=i)
   if(index>=0){
    const j=24-(Math.round((tries[index].playT-start)*fps)-i)/3
    if(Number.isInteger(j)&&j>=0){
     parts.push({input:await sharp(frame).resize(384,216).toBuffer(),left:j%5*384,top:Math.floor(j/5)*216})
     if(j===24){
      await sharp({create:{width:1920,height:1080,channels:3,background:'black'}}).composite(parts).jpeg({quality:92})
       .toFile(dir+'round5-'+String(index+1).padStart(2,'0')+'-'+tries[index].finish+'.jpg')
      parts.length=0
     }
    }
   }
  }
  if(i%120===0)console.log(i,at)
  if(tag==='round5' && i===cut)console.log('holds',await p.evaluate(()=>window.holds))
  if(tag==='round3' && i%15===0 && (i>1800 || i>1320&&i<1390))console.log('actors',i,await p.evaluate(()=>{
   const r=__r3d,e=r.tries.at(-1).end
   const keeper=r.allPoses().find(q=>q.playerId===e.goalie)
   return r.allPoses().filter(q=>q.rig.visible&&q.playerId&&q.mode!=='idle').map(q=>[
    q.playerId===e.shooter?'lost':'skater',q.layer?.playing,keeper?Math.round(Math.hypot(q.worldX.pos-keeper.worldX.pos,q.worldZ.pos-keeper.worldZ.pos)):null])
  }))
 }
}
} finally {await b.close()}
