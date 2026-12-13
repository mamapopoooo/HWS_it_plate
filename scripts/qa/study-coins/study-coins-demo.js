'use strict'
const id = key => document.getElementById(key)
const status = message => {id('status').textContent=message}
let group, locked = false, activeVersion='v1'
const messages={DAILY_ATTEMPT_LIMIT:'今天已练习 10 组。',INSUFFICIENT_VARIANTS:'可用变式不足，请换另一个单元。',UNIT_NOT_AVAILABLE:'该单元未开放。',QUIZ_NOT_ELIGIBLE:'本组不能领取学币。',INSUFFICIENT_FUNDS:'学币不足。',ATTEMPT_CLOSED:'这组题已交卷。'}
async function call(route,data) {
  const r=await fetch('/api/'+route,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const result=await r.json()
  if (result.state) applyState(result.state)
  return result
}
function applyState(s) {
  activeVersion=s.activeVersion
  id('version-controls').hidden=!activeVersion
  id('unit').querySelector('option[value=review]').disabled=Boolean(activeVersion)
  id('active-bank-version').textContent=activeVersion??''
  id('version-approve-checkbox').disabled=activeVersion==='v2'
  id('simulate-v2').disabled=activeVersion==='v2'||!id('version-approve-checkbox').checked
  id('coins').textContent=s.coins
  id('classroom').textContent=s.classroom
  id('day').textContent=s.day
  id('buy').disabled=s.owned||s.coins<20
  id('shop-state').textContent=s.owned?'测试饰品 · 已购':'测试饰品 · 20 学币'
}
function field(tag,text) {const el=document.createElement(tag); if(text!==undefined)el.textContent=text;return el}
function pack() {
  const form=new FormData(id('quiz-form'))
  return Object.fromEntries(group.questions.map(q=>[q.id,String(form.get(q.id)??'').trim()]))
}
function ready() {id('submit').disabled=!group||locked||Object.values(pack()).some(v=>!v)}
async function action(button,fn) {
  if (button.disabled) return
  button.disabled=true
  try { await fn() } catch { status('无法完成，请再试一次。') }
  finally {
    if (button.id==='submit') ready()
    else if (button.id==='simulate-v2') button.disabled=activeVersion==='v2'||!id('version-approve-checkbox').checked
    else if (button.id!=='buy') button.disabled=false
    else { const current=await call('state').catch(()=>null); if(current) applyState(current) }
  }
}
id('start').onclick=()=>action(id('start'),async()=>{
  const r=await call('start',{unit:id('unit').value})
  if(!r.ok)return status(messages[r.code]??'无法打开练习。')
  group=r; locked=false
  id('attempt-version').textContent=Array.from(new Set(r.questions.map(q=>q.version))).join('、')
  id('quiz').hidden=false;id('feedback').replaceChildren();id('claim').hidden=true
  id('attempt').textContent='今天第 '+r.ordinal+' / 10 组'+(r.resumed?'（继续未交卷）':'')
  const render=r.questions.map((q,i)=>{
    const set=field('fieldset');set.className='question';set.dataset.id=q.id;set.dataset.version=q.version
    const legend=field('legend',(i+1)+'. '+q.prompt);set.append(legend)
    if(q.choices){for(const choice of q.choices){
      const label=field('label');label.className='choice'
      const input=field('input');input.type='radio';input.name=q.id;input.value=choice
      label.append(input,document.createTextNode(choice));set.append(label)
    }}else{
      const input=field('input');input.type='text';input.name=q.id;input.inputMode='numeric'
      input.autocomplete='off';input.placeholder='输入答案';input.setAttribute('aria-label',legend.textContent)
      set.append(input)
    }
    return set
  })
  id('questions').replaceChildren(...render)
  ready();status('答完 5 题再交卷。')
  id('questions').querySelector('input')?.focus()
})
id('quiz-form').addEventListener('input',ready)
id('quiz-form').addEventListener('change',ready)
id('quiz-form').addEventListener('submit',event=>{
  event.preventDefault()
  action(id('submit'),async()=>{
    const r=await call('submit',{id:group.id,answers:pack()})
    if(!r.ok)return status(messages[r.code]??'无法交卷。')
    locked=true
    for(const input of id('questions').querySelectorAll('input'))input.disabled=true
    const h=field('strong','答对 '+r.correct+'/'+r.total+(r.pass?' · 达标':' · 未达标'))
    const list=field('ol')
    for(const item of r.results){
      const line=field('li',(item.correct?'正确：':'订正：')+item.explanation);line.className=item.correct?'good':'wrong';list.append(line)
    }
    id('feedback').replaceChildren(h,list);id('claim').hidden=!r.eligibleToday
    status(r.eligibleToday?'答题达标，可领取今日学币。':r.pass?'已批改，旧题组不发今日学币。':'先看订正，再练一组变式。')
  })
})
id('claim').onclick=()=>action(id('claim'),async()=>{
  const r=await call('claim',{attemptId:group.id})
  status(r.ok?(r.replayed?'今日学币已领取，不重复发放。':'已领取 '+r.delta+' 学币。'):(messages[r.code]??'领取失败。'))
})
id('buy').onclick=()=>action(id('buy'),async()=>{
  const r=await call('buy',{})
  status(r.ok?'购买成功：测试饰品。':messages[r.code]??'购买未完成。')
})
id('next-day').onclick=()=>action(id('next-day'),async()=>{
  const r=await call('next-day',{})
  if(!r.ok)return status('无法切换演练日期。')
  group=undefined;locked=false;id('quiz').hidden=true;id('attempt').textContent='';id('attempt-version').textContent='—'
  applyState(r);status('已快进到演练中的次日。')
})
id('version-approve-checkbox').onchange=()=>{id('simulate-v2').disabled=activeVersion==='v2'||!id('version-approve-checkbox').checked}
id('simulate-v2').onclick=()=>action(id('simulate-v2'),async()=>{
 const r=await call('simulate-v2',{checked:id('version-approve-checkbox').checked})
 status(r.ok?'模拟切换为 v2；已打开题组不改变。':'未通过模拟审批。')
})
call('state').then(applyState).catch(()=>status('本机演练服务未连接。'))
