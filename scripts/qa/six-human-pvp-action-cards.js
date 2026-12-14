// Only attached to the local authoritative arena shell; reuse the host's authenticated save().
let actionSlot=null, actionTarget=null, actionTurn=null

let humanArenaOpen=false
const arenaAlias=/^(left|right)-[123]$/
function aliasesForHumanPicker(){
 return new Map(['player','enemy'].flatMap((side,i)=>view.state.pets.filter(p=>p.side===side).map((p,j)=>[(i?'right-':'left-')+(j+1),p])))
}
function publishHumanPicker(){
 const frame=el('authoritative-arena')
 if(!frame?.contentWindow||!view?.state)return
 const aliases=aliasesForHumanPicker(), toAlias=id=>[...aliases].find(([,p])=>p.id===id)?.[0]??null
 const active=humanArenaOpen&&view.outcome===null&&!busy&&!view.own.locked&&!!remaining()
 const actor=active?view.state.pets.find(p=>p.id===actionSlot&&p.side===view.side&&p.hp):null
 const rules=humanActionRules
 const saved=actor?view.own.actions.find(x=>x.actor===actor.id):null
 const spent=view.own.actions.reduce((n,x)=>n+(rules[x.move]?.cost??0),0)
 const available=view.state.energy[view.side]-spent+(rules[saved?.move]?.cost??0)
 const pending=actor?actionTarget:null
 const m=MojingBattlePicker.marks(view.state.pets,actor?.id,pending,view.own.actions,rules)
 frame.contentWindow.postMessage({type:'human-pvp-picker-view',turn:view.turn,actor:toAlias(actor?.id),pending,
  enabled:view.outcome===null&&!busy&&!view.own.locked&&!!remaining(),
  own:[...aliases].filter(([,p])=>p.side===view.side&&p.hp).map(([id])=>id),
  valid:[...m.eligible].map(toAlias),picked:[...m.chosen].map(toAlias),saved:saved?.move??null,
  skills:actor?actor.skills.filter(move=>rules[move]&&moves[move]).map(move=>({id:move,name:moves[move][0],rule:rules[move],allowed:rules[move].cost<=available})):[],
 },'*')
}
window.addEventListener('message',event=>{
 const frame=el('authoritative-arena'), cmd=event.data
 if(event.source!==frame?.contentWindow||event.origin!=='null'||cmd?.type!=='human-pvp-picker-input'||
    Object.keys(cmd).sort().join()!=='op,type,value'||!view?.state||view.outcome||busy||view.own.locked||!remaining())return
 const aliases=aliasesForHumanPicker(), rules=humanActionRules
 if(cmd.op==='cancel'&&cmd.value===null){actionTarget=null;humanArenaOpen=false;renderHumanPvpActionCards();return}
 if(cmd.op==='clear'&&cmd.value===null&&humanArenaOpen&&actionSlot&&!actionTarget){
  el('controls').querySelector('[data-action-key="clear-action"]')?.click();return
 }
 if(cmd.op==='skill'&&typeof cmd.value==='string'&&Object.hasOwn(rules,cmd.value)&&humanArenaOpen){
  const button=[...el('controls').querySelectorAll('[data-action-key]')].find(b=>b.dataset.actionKey==='skill-'+cmd.value)
  if(!button||button.disabled)return
  if(rules[cmd.value].mode==='all'){
   actionTarget=cmd.value;renderHumanPvpActionCards()
  }else button.click()
  return
 }
 if(cmd.op!=='pet'||typeof cmd.value!=='string'||!arenaAlias.test(cmd.value))return
 const target=aliases.get(cmd.value)
 if(!target?.hp)return
 if(humanArenaOpen&&actionTarget){
  const actor=view.state.pets.find(x=>x.id===actionSlot&&x.side===view.side&&x.hp)
  const rule=rules[actionTarget]
  if(!actor||!actor.skills.includes(actionTarget)||!MojingBattlePicker.targets(view.state.pets,actor,rule).some(x=>x.id===target.id))return
  const move=actionTarget;actionTarget=null;humanArenaOpen=false
  save(actor.id,move,rule.mode==='all'?null:target.id);return
 }
 if(target.side!==view.side)return
 humanArenaOpen=true;actionSlot=target.id;actionTarget=null;renderHumanPvpActionCards()
})

function humanActionHasPending(){return actionTurn===view?.turn&&actionTarget!==null&&!view.own.locked}
function humanOwnOrder(alive,chosen,pending,rules){
 const panel=element('section');panel.className='pvp-own-order'
 panel.setAttribute('aria-label','本方预计出手顺序')
 panel.hidden=!!view.outcome
 if(panel.hidden)return panel
 const title=element('h3','本方预计出手顺序')
 const list=element('ol');list.setAttribute('aria-label','已保存的我方预计动作')
 const initiative=(actor,move)=>Number.isSafeInteger(actor?.speed)&&Number.isSafeInteger(rules[move]?.offset)
  ?actor.speed+rules[move].offset:null
 const selected=view.own.actions.map(action=>{
  const actor=alive.find(p=>p.id===action.actor)
  const at=initiative(actor,action.move)
  return at===null?null:{actor,move:action.move,at}
 }).filter(Boolean).sort((a,b)=>b.at-a.at)
 for(const row of selected){
  const tied=selected.filter(other=>other.at===row.at).length>1
  list.append(element('li',label(row.actor)+' · '+moves[row.move][0]+' · '+row.at+(tied?'（同速）':'')))
 }
 const readout=busy?'正在提交，排序仍按上次服务器保存的动作。':
  selected.length?'按公开速度和技能时序计算，只列本方；预计值越高，出手越早。':'还没有已保存的行动。'
 panel.append(title,element('p',readout),list)
 if(pending&&chosen){
  const at=initiative(chosen,pending)
  if(at!==null){
   const unsaved=element('p','未保存：'+label(chosen)+' · '+moves[pending][0]+' · '+at+'（待选目标，不计入上方顺序）')
   unsaved.dataset.unsaved=''
   panel.append(unsaved)
  }
 }
 panel.append(element('small','不猜对手行动，也不保证我方先手；同速、倒下和落空，以服务器结算为准。'))
 return panel
}
function humanSkillCopy(move,rule){
 const timing=rule.offset===0?'按基础速度':rule.offset>0?'出手速度 +'+rule.offset:'出手速度 −'+Math.abs(rule.offset)
 if(move==='heal')return ['heal','单体治疗 '+rule.value+' · '+timing,'治疗一名存活友方，最多回复 '+rule.value+' 生命，目标先倒则落空，不复活。']
 if(move==='ward')return ['shield','单体护盾 +'+rule.value+' · '+timing,'给一名存活友方增加 '+rule.value+' 护盾，优先吸收伤害。']
 const all=rule.mode==='all'
 return [all?'group':'damage',(all?'群攻 ':'单体伤害 ')+rule.value+' · '+timing,
  (all?'对每名存活敌方':'对一名敌方')+'造成 '+rule.value+' 基础伤害，护盾先吸收。']
}
function renderHumanPvpActionCards(){
 const host=el('controls'), party=view.state.pets.filter(p=>p.side===view.side)
 const alive=party.filter(p=>p.hp>0)
 if(actionTurn!==view.turn||!alive.some(p=>p.id===actionSlot)){
  actionTurn=view.turn; actionSlot=alive[0]?.id??null;actionTarget=null;humanArenaOpen=false
 }
 if(view.own.locked||view.outcome){actionTarget=null;humanArenaOpen=false}
 const rules=humanActionRules, cost=move=>rules[move]?.cost??0
 const saved=id=>view.own.actions.find(action=>action.actor===id)
 const locked=busy||!!view.outcome||view.own.locked||!remaining()
 const identity=JSON.stringify([view.turn,view.side,view.own.revision,view.own.locked,view.outcome,busy,locked,
  view.state.energy[view.side],view.state.pets.map(p=>[p.id,p.hp,p.max,p.speed,p.skills]),actionSlot,actionTarget,humanArenaOpen])
 if(host.dataset.actionDigest===identity)return
 host.dataset.actionDigest=identity
 const spent=view.own.actions.reduce((total,a)=>total+cost(a.move),0)
 const energy=view.state.energy[view.side]
 const button=(name,id,callback)=>{
  const b=element('button',name);b.type='button';b.dataset.actionKey=id;b.onclick=callback;return b
 }
 const active=document.activeElement
 const focusId=host.contains(active)?active?.dataset.actionKey:null
 host.tabIndex=-1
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
   const [kind,summary,detail]=humanSkillCopy(move,rule)
   skill.dataset.skillKind=kind
   skill.prepend(MojingBattlePicker.icon(move,rule))
   skill.title=detail+' '+summary.split(' · ')[1]+'，消耗 '+rule.cost+' 共享灵力。'
   skill.setAttribute('aria-description',skill.title)
   skill.append(element('small',summary))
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
 host.replaceChildren(tabs,element('h3',chosen?label(chosen)+' · 选择行动':'没有可行动灵宠'),hint,group,targets,humanOwnOrder(alive,chosen,actionTarget,rules))
 publishHumanPicker()
 const restore=id=>[...host.querySelectorAll('button')].find(b=>b.dataset.actionKey===id&&!b.disabled)
 if(focusId&&busy)host.focus({preventScroll:true})
 else if(active===host||focusId)(restore(focusId)||restore('slot-'+actionSlot))?.focus({preventScroll:true})
}
