async function attachPractice(token){
 let snapshot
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
   if(running||result||!complete())return
   unlockSound();running=true
   const actions=roster('p').map(p=>({actor:serverId(p.id),move:plan[p.id].move,target:serverId(plan[p.id].target)}))
   render()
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
 }
 byId('rest').onclick=submit
 byId('step').onclick=submit
 // The offline timeline predicts enemy actions. Hide it for server-owned plans.
 byId('timeline').hidden=true
}
