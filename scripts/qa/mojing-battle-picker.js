
/* Shared, read-only display logic for both local battle entries. Authority remains with each host. */
const MojingBattlePicker=(()=>{
 const kind=(move,rule)=>move==='heal'?'heal':move==='ward'?'shield':rule.mode==='all'?'group':'damage'
 const glyph={
  heal:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  shield:'M12 2 4 6v5c0 5 3 8 8 11 5-3 8-6 8-11V6z M9 12l2 2 4-4',
  group:'M12 2l2.7 7 7.3 3-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-3z M4 4l3 3m10 10 3 3m0-16-3 3M7 17l-3 3',
  damage:'M4 20 9 7l2-3-1 6-4 10zm6 0 5-13 2-3-1 6-4 10zm6 0 5-13 2-3-1 6-4 10z',
 }
 const ns='http://www.w3.org/2000/svg'
 const icon=(move,rule)=>{
  const tag=kind(move,rule), svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path')
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true')
  svg.setAttribute('class','mojing-skill-icon');svg.dataset.skillKind=tag
  path.setAttribute('d',glyph[tag]);svg.append(path);return svg
 }
 const targets=(pets,actor,rule)=>!actor?.hp||!rule?[]:pets.filter(p=>p.hp>0&&
   (rule.mode==='ally'?p.side===actor.side:p.side!==actor.side))
 const summary=(move,rule)=>({heal:'治疗 ',shield:'护盾 +',group:'对每个敌人 ',damage:'伤害 '})[kind(move,rule)]+rule.value
 const card=(move,rule,name,choose,disabled=false,selected=false)=>{
  const b=document.createElement('button'), title=document.createElement('b'), meta=document.createElement('small')
  b.type='button';b.className='mojing-skill';b.dataset.skill=move;b.dataset.skillKind=kind(move,rule)
  b.setAttribute('aria-label',name);b.setAttribute('aria-pressed',String(selected))
  b.disabled=disabled;b.onclick=choose
  title.textContent=name;meta.textContent=summary(move,rule)+' · '+rule.cost+' 灵力'
  b.title=meta.textContent+(rule.offset?' · 出手速度 '+(rule.offset>0?'+':'−')+Math.abs(rule.offset):' · 按基础速度')
  b.append(icon(move,rule),title,meta);return b
 }
 const marks=(pets,actorId,pending,actions,rules)=>{
  const actor=pets.find(p=>p.id===actorId)
  const eligible=new Set(targets(pets,actor,rules[pending]).map(p=>p.id))
  const chosen=new Set(actions.flatMap(a=>{
   if(a.target)return [a.target]
   if(rules[a.move]?.mode!=='all')return []
   return targets(pets,pets.find(p=>p.id===a.actor),rules[a.move]).map(p=>p.id)
  }))
  return {actor,eligible,chosen}
 }
 return Object.freeze({icon,kind,summary,targets,card,marks})
})()
