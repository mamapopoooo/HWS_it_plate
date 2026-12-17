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

 const aliases=/^(left|right)-[123]$/
 const picks=document.createElement('section');picks.id='arena-picker';picks.hidden=true
 picks.setAttribute('aria-label','战场技能选择');document.body.append(picks)
 let pickerView=null,paintedKey=''
 let waitingFocus=false
 const sendChoice=(op,value)=>parent.postMessage({type:'human-pvp-picker-input',op,value},'*')
 arena.addEventListener('click',event=>{
  event.preventDefault();event.stopImmediatePropagation()
  const button=event.target.closest('.standee'),alias=button?.closest('.pet')?.dataset.publicId
  if(!alias||button.disabled||!pickerView?.enabled||!aliases.test(alias))return
  waitingFocus=true;sendChoice('pet',alias)
 },true)
 function pin(){
  if(picks.hidden||!pickerView?.actor)return
  const pet=[...arena.querySelectorAll('figure')].find(f=>f.dataset.publicId===pickerView.actor)
  if(!pet)return
  const r=pet.getBoundingClientRect(), w=picks.offsetWidth,h=picks.offsetHeight
  picks.style.left=Math.max(4,Math.min(innerWidth-w-4,r.left+r.width/2-w/2))+'px'
  picks.style.top=Math.max(4,Math.min(innerHeight-h-4,r.bottom+5))+'px'
 }
 addEventListener('resize',pin)
 function skinPicker(){
  if(!pickerView)return
  const v={...pickerView,enabled:pickerView.enabled&&!painting&&current?.turn===pickerView.turn}
  for(const f of arena.querySelectorAll('figure.pet')){
   const alias=f.dataset.publicId,btn=f.querySelector('.standee')
   if(!btn||!alias)continue
   f.classList.toggle('arena-pick-ready',v.enabled&&v.valid.includes(alias))
   f.classList.toggle('arena-pick-locked',v.enabled&&v.picked.includes(alias))
   f.classList.toggle('arena-pick-actor',v.enabled&&v.actor===alias)
   btn.disabled=!v.enabled||!(v.pending?v.valid.includes(alias):v.own.includes(alias))
   btn.tabIndex=btn.disabled?-1:0
  }
  const key=JSON.stringify(v)
  if(key!==paintedKey){
   paintedKey=key;picks.hidden=!v.enabled||!v.actor
   if(!picks.hidden){
    const title=document.createElement('strong')
    title.textContent=v.pending?'点蓝色目标保存这招':'选择灵宠技能'
    const close=document.createElement('button');close.type='button';close.textContent='取消';close.onclick=()=>sendChoice('cancel',null)
    picks.replaceChildren(title)
    if(!v.pending)for(const s of v.skills)picks.append(MojingBattlePicker.card(s.id,s.rule,s.name,()=>{waitingFocus=true;sendChoice('skill',s.id)},!s.allowed,v.saved===s.id))
    if(v.saved&&!v.pending){
     const clear=document.createElement('button');clear.type='button';clear.textContent='清除此宠行动';clear.onclick=()=>sendChoice('clear',null);picks.append(clear)
    }
    picks.append(close)
   }
   if(waitingFocus){
    waitingFocus=false
    if(v.pending)arena.querySelector('.arena-pick-ready .standee:not(:disabled)')?.focus({preventScroll:true})
    else picks.querySelector('.mojing-skill:not(:disabled)')?.focus({preventScroll:true})
   }
  }
  pin()
 }
 function acceptPicker(v){
  const good=a=>Array.isArray(a)&&a.length<=6&&a.every(id=>typeof id==='string'&&aliases.test(id))
  if(typeof v.enabled!=='boolean'||!uint(v.turn)||!v.turn||!good(v.own)||!good(v.valid)||!good(v.picked)||
     !(v.actor===null||aliases.test(v.actor)&&v.own.includes(v.actor))||
     !(v.pending===null||moveIds.has(v.pending))||!(v.saved===null||moveIds.has(v.saved))||
     !Array.isArray(v.skills)||v.skills.length>8||!v.skills.every(s=>s&&moveIds.has(s.id)&&typeof s.name==='string'&&s.name.length<=20&&
      typeof s.allowed==='boolean'&&s.rule&&['foe','ally','all'].includes(s.rule.mode)&&uint(s.rule.cost)&&uint(s.rule.value)&&Number.isSafeInteger(s.rule.offset)))return
  pickerView=v;skinPicker()
 }

 const orient=document.createElement('span')
 orient.id='authoritative-side'
 byId('round').after(orient)
 function validate(packet){
  if(!keys(packet,'energy,last,outcome,pets,scene,seq,turn,type,viewer')||packet.type!=='human-pvp-public-frame'||
     !uint(packet.seq)||!uint(packet.turn)||!packet.turn||
     !Object.hasOwn(humanArenaMaps,packet.scene)||!split.includes(packet.viewer)||!outcome(packet.outcome)||!uint(packet.energy)||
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
  left.dataset.pvpRelation=packet.viewer==='player'?'ally':'enemy'
  right.dataset.pvpRelation=packet.viewer==='enemy'?'ally':'enemy'
  left.setAttribute('aria-label',packet.viewer==='player'?'左侧我方':'左侧对方')
  right.setAttribute('aria-label',packet.viewer==='enemy'?'右侧我方':'右侧对方')
  orient.textContent=packet.viewer==='player'?'左侧我方 · 右侧对方':'左侧对方 · 右侧我方'
  arena.dataset.scene=packet.scene
  orient.textContent+=' · '+humanArenaMaps[packet.scene]
  skinPicker()
 }
 // Read-only recap: only the latest validated and committed packet, not the animation queue.
 function updateRoundReceipt(packet,ids){
  let panel=document.querySelector('#pvp-round-receipt')
  if(!panel){
   panel=document.createElement('details');panel.id='pvp-round-receipt';panel.hidden=true
   const heading=document.createElement('summary'),list=document.createElement('ul')
   panel.append(heading,list);arena.parentElement.querySelector('.hud-top').append(panel)
  }
  const [heading,list]=panel.children
  const items=[]
  for(const e of packet.last?.events??[]){
   const pet=spriteFigure(ids.get(e.target))?.querySelector('.pet-name')?.textContent?.trim() || pick(ids.get(e.target))?.name
   if(!pet)continue
   let label,text
   if(e.kind==='heal'){label='治疗';text='回复 '+e.amount+' 点生命'}
   if(e.kind==='shield'){label='护盾';text='获得 '+e.amount+' 点护盾'}
   if(e.kind==='damage'&&e.loss===0&&e.absorbed>0){label='全额吸收';text='护盾吸收 '+e.absorbed+' 点，未扣生命'}
   if(e.kind==='damage'&&e.loss===0&&!e.absorbed){label='未扣生命';text='原因未确认'}
   if(e.kind==='damage'&&e.loss>0){label='命中';text='失去 '+e.loss+' 点生命'+(e.absorbed?'，护盾另吸收 '+e.absorbed+' 点':'')}
   if(!label)continue
   const row=document.createElement('li'),tag=document.createElement('strong')
   tag.textContent=label;row.append(tag,document.createTextNode(' · '+pet+' '+text));items.push(row)
  }
  heading.textContent='上回合战斗回执（'+items.length+'）'
  list.replaceChildren(...items);panel.hidden=!items.length
 }
 function settle(packet){
  const ids=mapFor(packet)
  for(const p of packet.pets)Object.assign(pick(ids.get(p.id)),{hp:p.hp,max:p.max,shield:p.shield})
  energy=packet.energy;turn=packet.turn
  result=packet.outcome===null?'':packet.outcome==='draw'?'平局':packet.outcome===packet.viewer?'我方获胜':'对方获胜'
  effects={};now=null;render();layout(packet);delete arena.dataset.fxStage
  byId('round').textContent='已同步回合 '+packet.seq+' · '+(result||'正在准备第 '+turn+' 回合')
  updateRoundReceipt(packet,ids)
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

 function playBaihuPose(actor){
  const figure=spriteFigure(actor)
  const image=figure?.querySelector('.standee img')
  if(reduced||!Image.prototype.decode||typeof image?.animate!=='function'||!window.mojingBaihuSlots?.includes(actor))return
  const d=actor.startsWith('p')?1:-1
  image.animate([
   {translate:'0 0',rotate:'0deg',scale:'1 1'},
   {translate:(d*17)+'px -4px',rotate:(d*6)+'deg',scale:'1.07 .95'},
   {translate:(d*24)+'px -12px',rotate:(-d*13)+'deg',scale:'.96 1.05'},
   {translate:(d*34)+'px 1px',rotate:(d*13)+'deg',scale:'1.12 .93'},
   {translate:(d*12)+'px 0',rotate:(d*5)+'deg',scale:'.98 1'},
   {translate:'0 0',rotate:'0deg',scale:'1 1'}
  ],{duration:255,easing:'steps(5,end)'})
  arena.dataset.baihuMotionCount=String(Number(arena.dataset.baihuMotionCount||0)+1)
 }
 function playZhengImpact(step){
  if(step.move!=='hit'||!window.mojingZhengSlots?.includes(step.actor))return
  const hit=step.events.find(e=>e.kind==='damage'&&e.actor===step.actor&&e.loss>0)
  const source=spriteFigure(step.actor)?.querySelector('.standee'),target=hit&&spriteFigure(hit.target)?.querySelector('.standee')
  if(!source||!target)return
  if(!reduced){
   const braid=document.createElement('span')
   braid.style.cssText='position:absolute;inset:25% 22%;color:#e8c991;pointer-events:none;z-index:3'
   braid.innerHTML='<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M2 10Q25 4 58 36M2 20Q25 10 58 36M2 31Q25 21 58 36M2 42Q25 32 58 36M2 53Q25 43 58 36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
   source.append(braid)
   setTimeout(()=>braid.remove(),220)
   braid.animate([{opacity:.65},{opacity:0}],{duration:205}).finished.then(()=>braid.remove(),()=>braid.remove())
  }
  requestAnimationFrame(()=>{
   if(!target.isConnected)return
   const horn=document.createElement('span');horn.dataset.zhengHorn=reduced?'static':'ink';horn.setAttribute('aria-hidden','true')
   horn.style.cssText='position:absolute;inset:24% 21%;pointer-events:none;z-index:3;color:#ffdb91'
   horn.innerHTML='<svg viewBox="0 0 64 64"><path d="M8 14Q27 21 58 32Q25 41 8 50L24 32Z" stroke="currentColor" stroke-width="3" fill="#aa553c"/></svg>'
   if(team(step.actor)==='e')horn.style.scale='-1 1'
   target.append(horn)
   setTimeout(()=>horn.remove(),reduced?105:220)
   if(!reduced) horn.animate([{opacity:.95},{opacity:0}],{duration:205}).finished.then(()=>horn.remove(),()=>horn.remove())
  })
 }
 function playYingzhaoImpact(step){
  if(step.move!=='hit'||!window.mojingYingzhaoSlots?.includes(step.actor))return
  const hit=step.events.find(e=>e.kind==='damage'&&e.actor===step.actor&&e.loss>0)
  const from=spriteFigure(step.actor)?.querySelector('.standee'),onto=hit&&spriteFigure(hit.target)?.querySelector('.standee')
  if(!from||!onto)return
  const dir=team(step.actor)==='e'?-1:1
  if(!reduced){
   from.querySelector('img')?.animate([{translate:'0 0'},{translate:dir*11+'px -10px',rotate:dir*-7+'deg',offset:.44},{translate:'0 0',rotate:'0deg'}],{duration:230})
   const wind=document.createElement('span');wind.dataset.yingzhaoWind='feather'
   wind.setAttribute('aria-hidden','true')
   wind.style.cssText='position:absolute;inset:23% 17%;pointer-events:none;color:#b0e0c7;z-index:3'
   wind.style.scale=dir+' 1'
   wind.innerHTML='<svg viewBox="0 0 60 60"><path d="M2 48Q21 9 42 17l16 14M5 53Q23 18 40 22l14 13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>'
   from.append(wind)
   wind.animate([{opacity:.85},{opacity:0}],{duration:220})
   setTimeout(()=>wind.remove(),235)
  }
  requestAnimationFrame(()=>{
   if(!onto.isConnected)return
   const seal=document.createElement('span');seal.dataset.yingzhaoSeal=reduced?'static':'ink'
   seal.setAttribute('aria-hidden','true')
   seal.style.cssText='position:absolute;inset:25% 21%;pointer-events:none;color:#f4d895;z-index:3'
   seal.innerHTML='<svg viewBox="0 0 64 64"><path d="M32 6l26 26-26 26L6 32zM32 12l20 20-20 20-20-20zM24 36q6-14 17-14-2 12-17 14z" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>'
   onto.append(seal)
   if(!reduced)seal.animate([{opacity:0},{opacity:1,offset:.23},{opacity:0}],{duration:235})
   setTimeout(()=>seal.remove(),reduced?105:250)
  })
 }
 function playYinyuImpact(step){
  if(step.move!=='hit'||!window.mojingYinyuSlots?.includes(step.actor))return
  const hit=step.events.find(e=>e.kind==='damage'&&e.actor===step.actor&&e.loss>0)
  const from=spriteFigure(step.actor)?.querySelector('.standee'),onto=hit&&spriteFigure(hit.target)?.querySelector('.standee')
  if(!from||!onto)return
  const dir=team(step.actor)==='e'?-1:1
  if(!reduced){

   const wind=document.createElement('span');wind.dataset.yinyuWind='feather'
   wind.setAttribute('aria-hidden','true')
   wind.style.cssText='position:absolute;inset:23% 17%;pointer-events:none;color:#dfba78;z-index:3'
   wind.style.scale=dir+' 1'
   wind.innerHTML='<svg viewBox="0 0 60 60"><path d="M4 37Q18 8 53 24M2 43Q24 63 58 38" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>'
   from.append(wind)
   wind.animate([{opacity:.85,scale:'1.2'},{opacity:0,scale:'.35'}],{duration:220})
   setTimeout(()=>wind.remove(),235)
  }
  requestAnimationFrame(()=>{
   if(!onto.isConnected)return
   const seal=document.createElement('span');seal.dataset.yinyuSeal=reduced?'static':'ink'
   seal.setAttribute('aria-hidden','true')
   seal.style.cssText='position:absolute;inset:25% 21%;pointer-events:none;color:#f4d895;z-index:3'
   seal.innerHTML='<svg viewBox="0 0 64 64"><path d="M33 10Q12 28 24 45Q35 56 52 47Q26 45 33 10ZM45 29a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>'
   onto.append(seal)
   if(!reduced)seal.animate([{opacity:0},{opacity:1,offset:.23},{opacity:0}],{duration:235})
   setTimeout(()=>seal.remove(),reduced?105:250)
  })
 }
 function playYangyuImpact(step){
  if(step.move!=='hit'||!window.mojingYangyuSlots?.includes(step.actor))return
  const hit=step.events.find(e=>e.kind==='damage'&&e.actor===step.actor&&e.loss>0)
  const from=spriteFigure(step.actor)?.querySelector('.standee'),onto=hit&&spriteFigure(hit.target)?.querySelector('.standee')
  if(!from||!onto)return
  const dir=team(step.actor)==='e'?-1:1
  if(!reduced){

   const wind=document.createElement('span');wind.dataset.yangyuWind='feather'
   wind.setAttribute('aria-hidden','true')
   wind.style.cssText='position:absolute;inset:23% 17%;pointer-events:none;color:#ffb668;z-index:3'
   wind.style.scale=dir+' 1'
   wind.innerHTML='<svg viewBox="0 0 60 60"><path d="M7 35l12-7m2 16 15-10m3 13 17-12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>'
   from.append(wind)
   wind.animate([{opacity:.85,scale:'.48'},{opacity:0,scale:'1.15'}],{duration:220})
   setTimeout(()=>wind.remove(),235)
  }
  requestAnimationFrame(()=>{
   if(!onto.isConnected)return
   const seal=document.createElement('span');seal.dataset.yangyuSeal=reduced?'static':'ink'
   seal.setAttribute('aria-hidden','true')
   seal.style.cssText='position:absolute;inset:25% 21%;pointer-events:none;color:#ffd492;z-index:3'
   seal.innerHTML='<svg viewBox="0 0 64 64"><path d="M32 7v11m0 28v11M7 32h11m28 0h11M14 14l8 8m20 20 8 8m0-36-8 8M22 42l-8 8M43 32a11 11 0 1 0-22 0 11 11 0 1 0 22 0Z" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>'
   onto.append(seal)
   if(!reduced)seal.animate([{opacity:0},{opacity:1,offset:.23},{opacity:0}],{duration:235})
   setTimeout(()=>seal.remove(),reduced?105:250)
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
   if(hits.length&&step.move==='hit')playBaihuPose(step.actor)
   if(hits.length&&step.move==='hit'&&!reduced&&window.mojingZhuqueSlots?.includes(step.actor)){
    const img=spriteFigure(step.actor)?.querySelector('.standee img')
    const d=step.actor.startsWith('p')?1:-1
    if(typeof img?.animate==='function'){
     img.animate([{translate:'0 0',filter:'none',rotate:'0deg',scale:'1'},{translate:'0 -17px',rotate:(-d*15)+'deg',scale:'1.2 1.1',filter:'drop-shadow(0 0 6px #f8b248)'},{translate:d*31+'px -3px',rotate:d*29+'deg',scale:'.88 1.14',filter:'drop-shadow('+(-d*13)+'px -5px 6px #ec5022) drop-shadow(0 0 8px #ffb336)'},{translate:'0 0',filter:'none',rotate:'0deg',scale:'1'}],{duration:265,easing:'steps(4,end)'})
     arena.dataset.zhuqueMotionCount=String(Number(arena.dataset.zhuqueMotionCount||0)+1)
    }
   }
   if(!reduced&&window.mojingXuanwuSlots?.includes(step.actor)&&step.events.some(e=>e.kind==='shield'&&e.actor===step.actor&&e.target===step.actor)){
    const img=spriteFigure(step.actor)?.querySelector('.standee img')
    if(typeof img?.animate==='function'){
     img.animate([{scale:'1',translate:'0 0',filter:'none'},{scale:'1.09 .82',translate:'0 8px',filter:'drop-shadow(0 7px 4px #275852)'},{scale:'1.04 .93',translate:'0 4px',filter:'drop-shadow(0 9px 10px #67c5b2)'},{scale:'1',translate:'0 0',filter:'none'}],{duration:375,easing:'steps(3,end)'})
     arena.dataset.xuanwuMotionCount=String(Number(arena.dataset.xuanwuMotionCount||0)+1)
    }
   }
   if(!reduced&&window.mojingChiruSlots?.includes(step.actor)){
    const img=spriteFigure(step.actor)?.querySelector('.standee img')
    const healed=[...new Set(step.events.filter(e=>e.kind==='heal'&&e.actor===step.actor&&e.amount>0).map(e=>e.target))]
    if(healed.length&&typeof img?.animate==='function'){
     img.animate([{transform:'translateY(0) rotate(0deg)'},{transform:'translateY(-12px) rotate(-9deg)'},{transform:'translateY(-5px) rotate(11deg)'},{transform:'translateY(0) rotate(0deg)'}],{duration:570,easing:'ease-in-out'})
     for(const id of healed){
      const target=spriteFigure(id)?.querySelector('.standee')
      if(!target)continue
      const ring=document.createElement('span')
      ring.style.cssText='position:absolute;left:50%;bottom:8%;width:62%;height:17%;border:2px solid #7df1ab;border-radius:50%;box-shadow:0 0 12px #46cf88;pointer-events:none;z-index:3'
      target.append(ring)
      ring.animate([{transform:'translate(-50%,0) scale(.65)',opacity:.25},{transform:'translate(-50%,-28px) scale(1.15)',opacity:.9},{transform:'translate(-50%,-48px) scale(1.4)',opacity:0}],{duration:520}).finished.then(()=>ring.remove(),()=>ring.remove())
     }
     arena.dataset.chiruMotionCount=String(Number(arena.dataset.chiruMotionCount||0)+1)
    }
   }
   if(hits.length&&step.move==='hit'&&!reduced&&window.mojingQinglongSlots?.includes(step.actor)){
    const standee=spriteFigure(step.actor)?.querySelector('.standee')
    const img=standee?.querySelector('img')
    const d=step.actor.startsWith('p')?1:-1
    if(typeof img?.animate==='function'){
     img.animate([{translate:'0 0'},{translate:-d*8+'px -5px',rotate:-d*12+'deg',scale:'.82 1.12'},{translate:d*14+'px -11px',rotate:d*8+'deg',scale:'1.12 .92'},{translate:'0 0'}],{duration:255})
     const cloud=document.createElement('span')
     cloud.style.cssText='position:absolute;left:50%;top:43%;width:55%;height:22%;border-radius:50%;background:radial-gradient(ellipse,#d8eee0,#78c7a8 31%,#4e8d77 56%,transparent 74%);pointer-events:none;z-index:3'
     standee.append(cloud)
     cloud.animate([{translate:'0 0',opacity:0},{translate:'0 0',opacity:0,offset:.38},{translate:d*42+'px -12px',opacity:.8,offset:.73},{translate:d*63+'px -15px',opacity:0}],{duration:255}).finished.then(()=>cloud.remove(),()=>cloud.remove())
     arena.dataset.qinglongMotionCount=String(Number(arena.dataset.qinglongMotionCount||0)+1)
    }
   }
   if(!reduced&&window.mojingLuwuSlots?.includes(step.actor)&&step.events.some(e=>e.kind==='shield'&&e.actor===step.actor&&e.target===step.actor)){
    const standee=spriteFigure(step.actor)?.querySelector('.standee')
    const img=standee?.querySelector('img')
    if(typeof img?.animate==='function'){
     img.animate([{translate:'0 0',rotate:'0deg'},{translate:'0 5px',rotate:'-5deg',offset:.26},{translate:'0 5px',rotate:'0deg',offset:.68},{translate:'0 0',rotate:'0deg'}],{duration:400})
     for(let i=0;i<9;i++){
      const tail=document.createElement('span')
      tail.style.cssText='position:absolute;bottom:16%;left:49%;width:6%;height:49%;border-left:2px solid #8fd4ac;border-radius:60%;transform-origin:50% 100%;pointer-events:none'
      standee.append(tail)
      tail.animate([{transform:'rotate(0deg) scaleY(.14)',opacity:0},{transform:'rotate('+((i-4)*15)+'deg) scaleY(1)',opacity:.9,offset:.46},{transform:'rotate('+((i-4)*17)+'deg) scaleY(.84)',opacity:0}],{duration:380}).finished.then(()=>tail.remove(),()=>tail.remove())
     }
     arena.dataset.luwuMotionCount=String(Number(arena.dataset.luwuMotionCount||0)+1)
    }
   }
     // The single-foot stamp is cosmetic and waits for the committed hit groups.
     if(hits.length&&step.move==='hit'&&!reduced&&window.mojingBifangSlots?.includes(step.actor)){
      const standee=spriteFigure(step.actor)?.querySelector('.standee')
      const img=standee?.querySelector('img')
      if(typeof img?.animate==='function'){
       img.animate([{translate:'0 0',scale:'1'},{translate:'0 -12px',scale:'.91 1.09',offset:.31},{translate:'0 5px',scale:'1.08 .92',offset:.53},{translate:'0 0',scale:'1'}],{duration:260})
       const flame=document.createElement('span')
       flame.dataset.bifangEmber='stamp'
       flame.setAttribute('aria-hidden','true')
       flame.style.cssText='position:absolute;bottom:9%;left:37%;width:32%;height:51%;pointer-events:none;z-index:3;transform-origin:48% 100%;clip-path:polygon(0% 100%,18% 72%,9% 45%,29% 65%,28% 34%,46% 54%,57% 0%,68% 42%,85% 25%,76% 65%,100% 52%,88% 100%);background:linear-gradient(10deg,#f5ddb1 2%,#f4a33e 37%,#c94e2b 75%,#863222);filter:drop-shadow(0 0 3px #dc9837)'
       standee.append(flame)
       flame.animate([{transform:'scale(.12 .04)',opacity:0},{transform:'scale(.12 .04)',opacity:0,offset:.44},{transform:'scale(1 .75)',opacity:.94,offset:.66},{transform:'translateY(-7px) scale(.74 1.04)',opacity:0}],{duration:260}).finished.then(()=>flame.remove(),()=>flame.remove())
       arena.dataset.bifangMotionCount=String(Number(arena.dataset.bifangMotionCount||0)+1)
      }
     }
   if(hits.length)showImpact(hits,step.actor,step.move,attackStyle(step.actor,step.move),reduced)
   playZhengImpact(step)
   playYingzhaoImpact(step)
   playYinyuImpact(step)
   playYangyuImpact(step)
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
    if(compatible(next)&&next.seq===current.seq+1&&safeReplay(next)){
     parent.postMessage({type:'mojing-replay-progress',seq:next.seq,playing:true},'*')
     try{await replay(next)}finally{parent.postMessage({type:'mojing-replay-progress',seq:next.seq,playing:false},'*')}
    }
    else log=[] // cold load or skipped round: show exact authoritative HP, never replay missing history
    settle(next)
   }
  }finally{painting=false;skinPicker()}
 }
 window.addEventListener('message',event=>{
  if(event.source!==parent)return
  if(event.data?.type==='human-pvp-picker-view'){acceptPicker(event.data);return}
  if(!validate(event.data))return
  const packet=event.data
  if(current&&packet.seq<=current.seq||latest&&packet.seq<latest.seq)return
  latest=packet
  void drain()
 })
})()
