// Runs only in the isolated V8 replay document. Never fetches, chooses actions or calls resolve/finish.
;(() => {
 const arena=byId('arena'), split=['player','enemy'], display=['p1','p2','p3','e1','e2','e3']
 const uint=v=>Number.isSafeInteger(v)&&v>=0
 const keys=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===fields
 const outcome=v=>v===null||['player','enemy','draw'].includes(v)
 const moveIds=new Set(['hit','cleave','wave','heal','ward','bite','thorn','swoop'])
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
 let current=null,latest=null,painting=false
 muted=true
 updateSound()
 byId('sound').setAttribute('aria-label','开启或关闭原版战斗音效')
 arena.addEventListener('click',event=>event.stopImmediatePropagation(),true)
 const orient=document.createElement('span')
 orient.id='authoritative-side'
 byId('round').after(orient)
 function validate(packet){
  if(!keys(packet,'energy,last,outcome,pets,seq,turn,type,viewer')||packet.type!=='human-pvp-public-frame'||
     !uint(packet.seq)||!uint(packet.turn)||!packet.turn||
     !split.includes(packet.viewer)||!outcome(packet.outcome)||!uint(packet.energy)||
     !Array.isArray(packet.pets)||packet.pets.length!==6)return false
  const ids=new Map()
  for(const p of packet.pets){
   if(!keys(p,'hp,id,max,shield,side')||!(/^(left|right)-[123]$/).test(p.id)||ids.has(p.id)||!split.includes(p.side)||
      (p.id.startsWith('left-')?p.side!=='player':p.side!=='enemy')||!uint(p.hp)||!uint(p.max)||!p.max||p.hp>p.max||!uint(p.shield))return false
   ids.set(p.id,p)
  }
  if(split.some(side=>packet.pets.filter(p=>p.side===side).length!==3))return false
  if(!packet.last)return packet.last===null&&packet.seq===0
  if(!keys(packet.last,'events,seq,turn')||packet.last.seq!==packet.seq||!packet.seq||
     !uint(packet.last.turn)||packet.last.turn>packet.turn||!Array.isArray(packet.last.events)||packet.last.events.length>24)return false
  const fields={shield:'actor,amount,kind,move,target',heal:'actor,amount,kind,move,target',
   damage:'absorbed,actor,kind,ko,loss,move,target',cancelled:'actor,kind,move',target_down:'actor,kind,move,target'}
  return packet.last.events.every(e=>{
   if(!e||!Object.hasOwn(fields,e.kind)||!keys(e,fields[e.kind])||!ids.has(e.actor)||!moveIds.has(e.move))return false
   if(e.kind==='cancelled')return true
   if(!ids.has(e.target))return false
   const friendly=ids.get(e.actor).side===ids.get(e.target).side
   if(e.kind==='target_down')return true
   if(e.kind==='damage')return !friendly&&uint(e.absorbed)&&uint(e.loss)&&typeof e.ko==='boolean'
   return friendly&&e.move===(e.kind==='heal'?'heal':'ward')&&uint(e.amount)
  })
 }
 function mapFor(packet){
  return new Map(split.flatMap((side,i)=>packet.pets.filter(p=>p.side===side).map((p,j)=>[p.id,display[i*3+j]])))
 }
 function attachNameplate(figure){
  const identity=figure.querySelector('.identity')
  const name=identity.querySelector(':scope > b')
  const bars=identity.querySelector(':scope > progress, :scope > .vital-bars')
  if(!name||!bars)return // already grouped in this render
  const group=document.createElement('span')
  group.className='pvp-nameplate-stack'
  identity.prepend(group)
  group.append(name,bars)
  identity.classList.add('pvp-nameplate')
 }
 function layout(packet){
  const map=mapFor(packet)
  for(const p of packet.pets){
   const figure=spriteFigure(map.get(p.id))
   figure.dataset.publicId=p.id
   figure.querySelector('.standee').tabIndex=-1
   attachNameplate(figure)
  }
  const left=arena.querySelector('.side:not(.enemy)'), right=arena.querySelector('.side.enemy')
  left.setAttribute('aria-label',packet.viewer==='player'?'左侧我方':'左侧对方')
  right.setAttribute('aria-label',packet.viewer==='enemy'?'右侧我方':'右侧对方')
  orient.textContent=packet.viewer==='player'?'左侧我方 · 右侧对方':'左侧对方 · 右侧我方'
 }
 function settle(packet){
  const ids=mapFor(packet)
  for(const p of packet.pets)Object.assign(pick(ids.get(p.id)),{hp:p.hp,max:p.max,shield:p.shield})
  energy=packet.energy;turn=packet.turn
  result=packet.outcome===null?'':packet.outcome==='draw'?'平局':packet.outcome===packet.viewer?'我方获胜':'对方获胜'
  effects={};now=null;render();layout(packet);delete arena.dataset.fxStage
  byId('round').textContent='已同步回合 '+packet.seq+' · '+(result||'正在准备第 '+turn+' 回合')
  arena.dataset.committedSeq=String(packet.seq)
  arena.dataset.outcome=packet.outcome??''
  current=packet
 }
 function compatible(packet){
  return current&&packet.viewer===current.viewer&&
   JSON.stringify([...mapFor(current)])===JSON.stringify([...mapFor(packet)])
 }
 function safeReplay(packet){
  const state=new Map(current.pets.map(p=>[p.id,{hp:p.hp,max:p.max,shield:p.shield}]))
  for(const e of packet.last.events){
   const actor=state.get(e.actor),target=state.get(e.target)
   if(e.kind==='cancelled'){if(actor.hp!==0)return false;continue}
   if(!actor.hp)return false
   if(e.kind==='target_down'){if(target.hp!==0)return false;continue}
   if(!target.hp)return false
   if(e.kind==='damage'){
    if(e.absorbed>target.shield||e.loss>target.hp||e.ko!==(e.loss===target.hp))return false
    target.shield-=e.absorbed;target.hp-=e.loss
   }else if(e.kind==='heal'){
    if(target.hp+e.amount>target.max)return false
    target.hp+=e.amount
   }else target.shield+=e.amount
  }
  return packet.pets.every(p=>{
   const expected=state.get(p.id)
   return expected.hp===p.hp&&expected.max===p.max&&(expected.shield===p.shield||packet.outcome===null&&p.shield===0)
  })
 }
 async function replay(packet){
  const ids=mapFor(packet)
  turn=packet.last.turn
  const steps=[]
  for(const e of packet.last.events){
   const event={...e,actor:ids.get(e.actor),...(Object.hasOwn(e,'target')?{target:ids.get(e.target)}:{})}
   const last=steps.at(-1)
   if(last&&e.kind==='damage'&&last.events[0].kind==='damage'&&last.actor===event.actor&&last.move===e.move)last.events.push(event)
   else steps.push({actor:event.actor,move:e.move,events:[event]})
  }
  for(const step of steps){
   effects={};render();layout(packet)
   playSkillSound(step)
   log.unshift(action(step));render();layout(packet)
   const hits=step.events.filter(e=>e.kind==='damage').map(e=>e.target)
   const kind=step.events[0].kind
   arena.dataset.fxStage=hits.length?'impact':'resolve'
   if(hits.length)showImpact(hits,step.actor,step.move,attackStyle(step.actor,step.move),reduced)
   await frameDelay(hits.length?(reduced?130:275):kind==='heal'?(reduced?240:640):kind==='shield'?(reduced?180:420):40)
  }
 }
 async function drain(){
  if(painting)return
  painting=true
  try{
   while(latest){
    const next=latest;latest=null
    if(compatible(next)&&next.seq<=current.seq)continue
    if(compatible(next)&&next.seq===current.seq+1&&safeReplay(next))await replay(next)
    else log=[] // cold load or skipped round: show exact authoritative HP, never replay missing history
    settle(next)
   }
  }finally{painting=false}
 }
 window.addEventListener('message',event=>{
  if(event.source!==parent||!validate(event.data))return
  const packet=event.data
  if(current&&packet.seq<=current.seq||latest&&packet.seq<latest.seq)return
  latest=packet
  void drain()
 })
})()
