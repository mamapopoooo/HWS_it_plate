async function attachPractice(token){
 let snapshot
 let disconnected=false
 const call=async(path,body)=>{
   const r=await fetch(path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token},body:body&&JSON.stringify(body)})
   if(!r.ok)throw Error(path+' '+r.status)
   return r.json()
 }
 const serverId=id=>(team(id)==='p'?'player':'enemy')+(Number(id.slice(1))-1)
 const localId=id=>pets.find(p=>serverId(p.id)===id)?.id
 const apply=s=>{
   for(const entry of s.state.pets){
     const p=pick(localId(entry.id))
     Object.assign(p,{hp:entry.hp,max:entry.max,shield:entry.shield,speed:entry.speed})
     if(entry.side==='player')choices[p.idx]=entry.skills.filter(key=>Object.hasOwn(moves,key))
   }
   turn=s.turn;energy=s.state.energy.player;enemyEnergy=s.state.energy.enemy
   result=({player:'我方获胜',enemy:'敌方获胜',draw:'平局'})[s.outcome]||''
   plan=Object.create(null);queue=null;now=null;effects={};snapshot=s;render()
   byId('timeline').replaceChildren()
   byId('round').dataset.seq=String(s.seq)
 }
 apply(await call('/start',{}))
 byId('late').closest('details').hidden=true
 const submit=async()=>{
   if(running||result||disconnected||!complete())return
   unlockSound();running=true
   const actions=roster('p').map(p=>({actor:serverId(p.id),move:plan[p.id].move,target:serverId(plan[p.id].target)}))
   render()
   try {
    const receipt=await call('/lock',{battleId:snapshot.battleId,turn,id:'round-'+turn,actions})
    const next=await call('/snapshot')
    if(next.seq!==receipt.seq||next.battleId!==snapshot.battleId)throw Error('snapshot mismatch')
    const steps=[]
    for(const raw of receipt.events){
      const ev={...raw,actor:localId(raw.actor),target:localId(raw.target)}
      if(steps.at(-1)?.actor!==ev.actor)steps.push({actor:ev.actor,move:ev.move,events:[]})
      steps.at(-1).events.push(ev)
    }
    for(const step of steps){effects={};playSkillSound(step);log.unshift(action(step));render();await frameDelay(100)}
    running=false;apply(next)
   } catch {
     disconnected=true;running=false
     plan=Object.create(null)
     render()
     byId('message').textContent='连接中断，已清空预览。请刷新后继续。'
   }
 }
 byId('rest').onclick=submit
 byId('step').onclick=submit
 // Do not re-show the offline timeline: it contains fabricated enemy plans.
 const timeline=byId('timeline')
 timeline.hidden=true
 timeline.inert=true
 timeline.setAttribute('aria-hidden','true')
 timeline.style.display='none'
 const own=document.createElement('section')
 own.id='dev-own-order'
 own.setAttribute('aria-label','我方预计出手顺序')
 const title=document.createElement('strong')
 title.textContent='预计出手 · 只显示我方'
 const hint=document.createElement('span')
 hint.textContent='同速及对手行动可能改变结果。'
 const clear=document.createElement('button')
 clear.type='button'
 clear.textContent='清空我方动作'
 const rows=document.createElement('ol')
 rows.className='timeline'
 rows.setAttribute('aria-label','已选的我方动作')
 const empty=document.createElement('span')
 empty.textContent='本轮尚未选择动作。'
 const heal=document.createElement('span')
 heal.textContent='慢疗：目标先倒会落空。'
 for(const node of [title,hint,empty,heal])Object.assign(node.style,{display:'block',lineHeight:'1.25'})
 Object.assign(own.style,{fontSize:'12px',maxWidth:'100%',overflowWrap:'anywhere'})
 clear.style.fontSize='12px'
 own.append(title,hint,clear,rows,empty,heal)
 timeline.after(own)
 let previous
 const syncOwn=()=>{
   timeline.replaceChildren()
   const ruleOf=resolveSixRound.moveRule
   const selected=disconnected||running||result||typeof ruleOf!=='function'?[]:snapshot.state.pets
     .filter(p=>p.side==='player'&&p.hp>0)
     .flatMap(p=>{
       const id=localId(p.id), action=plan[id]
       const rule=ruleOf(action?.move)
       if(!id||!rule||!p.skills.includes(action.move)||!moves[action.move])return []
       return [{id,move:action.move,initiative:p.speed+rule.offset}]
     }).sort((a,b)=>b.initiative-a.initiative)
   const key=JSON.stringify(selected)
   if(key!==previous){
     const items=selected.map(a=>{
       const li=document.createElement('li')
       li.dataset.actor=a.id
       li.dataset.move=a.move
       li.dataset.initiative=String(a.initiative)
       li.dataset.team='p'
       li.textContent=pick(a.id).name+' · '+moves[a.move].name+' · '+a.initiative
       return li
     })
     rows.replaceChildren(...items)
     previous=key
   }
   empty.style.display=selected.length||running||result?'none':'block'
   clear.disabled=disconnected||running||!!result||selected.length===0
   if(disconnected)byId('rest').disabled=byId('step').disabled=true
   heal.style.display=selected.some(a=>a.move==='heal')?'block':'none'
 }
 clear.onclick=()=>{
   if(running||result)return
   plan=Object.create(null)
   render()
 }
 // Every plan/target/turn change renders fresh planner children; do not read the offline timeline.
 new MutationObserver(syncOwn).observe(byId('planner'),{childList:true})
 syncOwn()
}
