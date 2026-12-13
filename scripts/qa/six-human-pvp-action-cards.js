// Only attached to the local authoritative arena shell; reuse the host's authenticated save().
let actionSlot=null, actionTarget=null, actionTurn=null
function humanActionHasPending(){return actionTurn===view?.turn&&actionTarget!==null&&!view.own.locked}
function renderHumanPvpActionCards(){
 const host=el('controls'), party=view.state.pets.filter(p=>p.side===view.side)
 const alive=party.filter(p=>p.hp>0)
 if(actionTurn!==view.turn||!alive.some(p=>p.id===actionSlot)){
  actionTurn=view.turn; actionSlot=alive[0]?.id??null;actionTarget=null
 }
 if(view.own.locked||view.outcome)actionTarget=null
 const rules=humanActionRules, cost=move=>rules[move]?.cost??0
 const saved=id=>view.own.actions.find(action=>action.actor===id)
 const locked=busy||!!view.outcome||view.own.locked||!remaining()
 const spent=view.own.actions.reduce((total,a)=>total+cost(a.move),0)
 const energy=view.state.energy[view.side]
 const button=(name,id,callback)=>{
  const b=element('button',name);b.type='button';b.dataset.actionKey=id;b.onclick=callback;return b
 }
 const focusId=document.activeElement?.dataset.actionKey
 const tabs=element('div');tabs.className='pvp-pet-cards';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','我方灵宠卡')
 for(const p of party){
  const current=saved(p.id), card=button(label(p), 'slot-'+p.id,()=>{
   actionSlot=p.id;actionTarget=null;renderHumanPvpActionCards()
  })
  card.className='pvp-pet-card'
  card.setAttribute('aria-label',label(p)+'灵宠卡')
  card.setAttribute('aria-pressed',String(p.id===actionSlot))
  card.disabled=p.hp===0||busy
  card.append(element('small',p.hp+' / '+p.max+' HP'))
  card.append(element('small',p.hp===0?'已倒下':current?'已存：'+(moves[current.move]?.[0]??current.move):'未选 · 待命'))
  tabs.append(card)
 }
 const chosen=alive.find(p=>p.id===actionSlot)
 const group=element('div');group.className='pvp-action-buttons'
 group.setAttribute('role','group');group.setAttribute('aria-label','技能按钮')
 const targets=element('div'); targets.className='pvp-action-buttons'
 targets.setAttribute('role','group');targets.setAttribute('aria-label','选择技能目标')
 const hint=element('p')
 if(chosen){
  const current=saved(chosen.id), available=energy-spent+(current?cost(current.move):0)
  for(const move of chosen.skills){
   const rule=rules[move], name=moves[move]?.[0]
   if(!rule||!name)continue
   const skill=button(name+' · '+rule.cost+' 灵力','skill-'+move,()=>{
    if(locked||!remaining()||rule.cost>available)return
    if(rule.mode==='all'){
     actionTarget=null;save(chosen.id,move,null)
    }else{
     actionTarget=move;renderHumanPvpActionCards()
     targetsFromDom()?.focus()
    }
   })
   skill.setAttribute('aria-label',name)
   skill.setAttribute('aria-pressed',String((actionTarget??current?.move)===move))
   skill.disabled=locked||rule.cost>available
   if(rule.cost>available)skill.append(element('small','灵力不足'))
   group.append(skill)
  }
  const rule=rules[actionTarget]
  if(rule&&!locked){
   hint.textContent='为'+label(chosen)+'的'+moves[actionTarget][0]+'选择目标。'+(current?'新目标保存前，原行动仍有效。':'尚未提交动作。')
   for(const p of view.state.pets.filter(p=>p.hp>0&&(rule.mode==='ally')===(p.side===view.side))){
    targets.append(button(label(p),'target-'+p.id,()=>{
     const actor=view.state.pets.find(x=>x.id===actionSlot&&x.side===view.side&&x.hp>0)
     const target=view.state.pets.find(x=>x.id===p.id&&x.hp>0)
     const selected=rules[actionTarget]
     if(!actor||!target||!remaining()||busy||view.outcome||view.own.locked||!selected||
        (target.side===view.side)!==(selected.mode==='ally')||!actor.skills.includes(actionTarget))return
     const move=actionTarget;actionTarget=null;save(actor.id,move,target.id)
    }))
   }
   group.append(button('取消选目标','cancel-target',()=>{actionTarget=null;renderHumanPvpActionCards()}))
  }else if(current){
   const aimed=view.state.pets.find(p=>p.id===current.target)
   hint.textContent='已保存：'+moves[current.move][0]+' → '+(aimed?label(aimed):'全部对方')
  }else hint.textContent='先选技能，再点有效目标。'
  if(current&&!locked&&!actionTarget)group.append(button('清除此宠行动','clear-action',()=>save(chosen.id,'',null)))
 }
 function targetsFromDom(){return host.querySelector('[aria-label="选择技能目标"] button')}
 const meter=el('energy')
 meter.textContent='共享灵力 '+energy+'/100 · 已用 '+spent+' · 还可用 '+Math.max(0,energy-spent)
 const confirm=el('confirm')
 confirm.disabled=locked||view.own.actions.length!==alive.length||humanActionHasPending()
 host.replaceChildren(tabs,element('h3',chosen?label(chosen)+' · 选择行动':'没有可行动灵宠'),hint,group,targets)
 const restore=focusId&&[...host.querySelectorAll('button')].find(b=>b.dataset.actionKey===focusId&&!b.disabled)
 restore?.focus({preventScroll:true})
}
