// This script runs only in the existing opaque DEV srcdoc. No requests or parent access.
;(() => {
 if(typeof byId!=='function'||typeof resolveSixRound!=='function'||typeof roster!=='function')return
 const old=byId('timeline'), planner=byId('planner')
 const ruleOf=resolveSixRound.moveRule
 if(!old||!planner||typeof ruleOf!=='function')return
 const own=document.createElement('section')
 own.id='ranked-own-order'
 own.setAttribute('aria-label','我方预计出手顺序')
 own.style.fontSize='11px'
 const note=document.createElement('div')
 note.textContent='预计出手 · 只显示我方。同速及对手行动可能改变结果。'
 const list=document.createElement('ol')
 list.className='timeline'
 list.setAttribute('aria-label','已选的我方动作')
 const heal=document.createElement('div')
 heal.textContent='慢疗：目标先倒会落空。'
 own.append(note,list,heal)
 old.after(own)
 let previous
 const sync=()=>{
   // V8 still computes its own offline forecast for play; do not read/display that forecast.
   old.replaceChildren()
   const rows=running||result?[]:roster('p').flatMap(p=>{
     const a=plan[p.id], rule=ruleOf(a?.move)
     if(!rule||!choices[p.idx]?.includes(a.move)||!moves[a.move])return []
     return [{id:p.id,skill:a.move,initiative:p.speed+rule.offset}]
   }).sort((a,b)=>b.initiative-a.initiative)
   const key=JSON.stringify(rows)
   if(previous!==key){
     list.replaceChildren(...rows.map(row=>{
       const item=document.createElement('li')
       item.dataset.actor=row.id
       item.dataset.move=row.skill
       item.dataset.initiative=String(row.initiative)
       item.dataset.team='p'
       item.textContent=pick(row.id).name+' · '+moves[row.skill].name+' · '+row.initiative
       return item
     }))
     previous=key
   }
   heal.hidden=!rows.some(row=>row.skill==='heal')
 }
 new MutationObserver(sync).observe(planner,{childList:true})
 sync()
})()
