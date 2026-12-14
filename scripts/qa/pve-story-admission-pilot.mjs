import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { openPveCandidate, qaPveCollectible } from './pve-story-admission.mjs'

const ttlMs=120_000
const validTurn=input=>!!input&&Object.keys(input).length===3&&
 typeof input.id==='string'&&/^[a-f0-9-]{36}$/.test(input.id)&&Number.isSafeInteger(input.round)&&input.round>=1&&input.round<=12&&
 Array.isArray(input.choices)&&input.choices.length>0&&input.choices.length<=3&&input.choices.every(step=>
  step&&Object.keys(step).length===3&&typeof step.actor==='string'&&/^p[1-3]$/.test(step.actor)&&
  ['hit','heal','ward','cleave'].includes(step.move)&&(step.target===null||typeof step.target==='string'&&/^[pe][1-3]$/.test(step.target)))
const fail=(status,code)=>{throw {status,code}} // public errors contain no credential or server detail
function page(nonce,redeemEnabled){
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>授权 PvE 本机试点</title>'+
 '<style nonce="'+nonce+'">body{font:16px system-ui;margin:16px auto;padding:12px;max-width:780px;color:#1d3429;background:#f2f7ee}label,fieldset{display:block;margin:.5rem 0}button,select,input{font:inherit;padding:.35rem;margin:.25rem}output{display:block;min-height:1.5em}</style>'+
 '<h1>授权 PvE 本机试点</h1><p>仅限虚构账号和短时专用凭证，不是正式登录。</p>'+
 '<form id="login"><label>测试凭证 <input id="credential" type="password" autocomplete="off" required></label><button id="sign-in">进入测试</button></form>'+
 '<output id="notice"></output><section id="pilot" hidden><p id="balance"></p><details><summary id="receipt">首通回执</summary><ol id="receipts"></ol></details>'+
 (redeemEnabled?'<section id="collectible-display" hidden><h2>测试收藏品兑换</h2><img id="bookmark-art" src="/pilot/art/bookmark.webp" alt="昆仑行记书签，浅玉片和红色流苏" width="104" height="104"><p id="shop-name"></p><p id="shop-price"></p><button id="redeem">兑换书签</button><p id="shop-status"></p><p id="shop-receipt"></p></section>':'')+
 '<div id="catalog" aria-label="可信关卡目录"></div><button id="refresh">读取当前状态</button><p id="active-stage"></p><p id="round"></p><div id="moves"></div><button id="commit" hidden>提交本轮行动</button></section>'+
 '<script nonce="'+nonce+'">'+browserCode+'</script></html>'
}

const browserCode=String.raw`
const $=id=>document.getElementById(id)
let bearer='',screen=null,busy=false
const errors={SESSION_REQUIRED:'请先填写有效的测试凭证。凭证到期或撤权后不能继续。',TURN_UNAVAILABLE:'本轮行动不可用，请读取当前状态。',ROOM_UNAVAILABLE:'无法开始或继续这场测试。',INVALID_INPUT:'提交格式不正确。',EXCHANGE_REJECTED:'测试兑换未完成。'}
async function call(endpoint,{body,secret=bearer}={}){
 if(busy)return
 busy=true;$('notice').textContent=''
 for(const id of ['sign-in','refresh','commit','redeem'])if($(id))$(id).disabled=true
 $('catalog').querySelectorAll('button').forEach(b=>b.disabled=true)
 try {
  const headers={Authorization:'Bearer '+secret}
  if(body)headers['Content-Type']='application/json'
  const res=await fetch('/pilot/'+endpoint,{headers,cache:'no-store',...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const out=await res.json()
  if(!res.ok){
   if(res.status===401){bearer='';screen=null}
   throw Error(errors[out.code]||'本机测试暂不可用。')
  }
  bearer=secret;screen=out
  const exchange=out.exchange?.status
  $('notice').textContent=exchange==='purchased'?'兑换成功，已保存测试回执。':exchange==='owned'?'已拥有，不重复扣除灵币。':exchange==='insufficient'?'测试灵币不足，未扣款。':'已进入授权测试。'
 } catch(e){$('notice').textContent=e.message}finally{
  busy=false;$('sign-in').disabled=false
  render()
 }
}
function render(){
 $('pilot').hidden=!screen
 if(!screen)return
 const {room,summary,names,catalog}=screen
 const labels=new Map(catalog.map(stage=>[stage.id,stage.label]))
 $('balance').textContent='测试灵币：'+summary.spiritCoins
 const showcase=$('collectible-display'), item=screen.collectible
 if(showcase){
  showcase.hidden=!item
  if(item){
   const bought=summary.collectibles.find(r=>r.sku===item.sku)
   const short=summary.spiritCoins<item.price
   $('shop-name').textContent=item.title
   $('shop-price').textContent='价格：'+item.price+' 测试灵币'
   $('shop-status').textContent=bought?'已持有':short?'余额不足，不能兑换':'余额足够，可兑换一次'
   $('shop-receipt').textContent=bought?'兑换回执：'+bought.id:''
   $('redeem').disabled=!!bought||short
  }
 }
 $('receipt').textContent='首通回执：'+summary.receipts.length+' 张'
 $('receipts').replaceChildren(...catalog.filter(s=>summary.receipts.some(r=>r.stage===s.id)).map(s=>{
  const r=summary.receipts.find(r=>r.stage===s.id)
  const li=document.createElement('li')
  li.textContent=(labels.get(r.stage)??r.stage)+'：+'+r.coins+' 灵币，每只参战宠 +'+r.xpPerPet+' 经验'
  li.dataset.receiptStage=r.stage;return li
 }))
 const groups=[['昆仑守卷','story-'],['章莪听石','zhange-'],['观山塔','tower-']]
 $('catalog').replaceChildren(...groups.map(([title,prefix])=>{
  const group=document.createElement('section'), h=document.createElement('h2')
  h.textContent=title;group.append(h)
  catalog.filter(s=>s.id.startsWith(prefix)).forEach(s=>{
   const b=document.createElement('button')
   b.textContent=s.label+(s.cleared?'（已通关）':s.unlocked?'':'（未解锁）')
   b.dataset.stage=s.id
   if(s.id==='story-1')b.id='open'
   b.disabled=!s.unlocked||!!room&&!room.result
   b.onclick=()=>call('start',{body:{stage:s.id}});group.append(b)
  })
  return group
 }))
 $('refresh').disabled=false
 $('active-stage').textContent=room?(labels.get(room.stage)??''):''
 $('commit').hidden=!room||!!room.result;$('commit').disabled=!room||!!room.result
 $('round').textContent=!room?'尚未开战':room.result==='win'?'已通关':room.result?'结算结束':'第 '+room.round+' 回合'
 $('moves').replaceChildren()
 if(!room||room.result)return
 room.state.pets.filter(x=>x.side==='player'&&x.hp).forEach(p=>{
  const field=document.createElement('fieldset'), name=document.createElement('legend')
  name.textContent=p.name;field.append(name)
  const move=document.createElement('select'), target=document.createElement('select')
  move.id='move-'+p.id;move.setAttribute('aria-label',p.name+'招式')
  target.id='target-'+p.id;target.setAttribute('aria-label',p.name+'目标')
  for(const m of p.skills)move.add(new Option(names[m]||m,m))
  const reset=()=>{
   const side=['heal','ward'].includes(move.value)?'player':'enemy'
   target.disabled=move.value==='cleave'
   target.replaceChildren(...(target.disabled?[new Option('全体','')]:room.state.pets.filter(x=>x.hp&&x.side===side).map(x=>new Option(x.name,x.id))))
  }
  move.onchange=reset;reset();field.append(move,target);$('moves').append(field)
 })
}
$('login').onsubmit=e=>{e.preventDefault();const value=$('credential').value.trim();$('credential').value='';call('state',{secret:value})}
$('refresh').onclick=()=>call('state')
if($('redeem'))$('redeem').onclick=()=>call('redeem',{body:{sku:screen.collectible.sku}})
$('commit').onclick=()=>{
 const room=screen.room
 const choices=room.state.pets.filter(x=>x.side==='player'&&x.hp).map(x=>({actor:x.id,move:$('move-'+x.id).value,target:$('target-'+x.id).value||null}))
 call('turn',{body:{id:room.id,round:room.round,choices}})
}
`;

export async function startAdmissionPilot({enabled=false,enableCollectible=false,slot,readMember,readPet,readParty,clock=Date.now}={}){
 if(process.platform!=='win32'||process.env.NODE_ENV!=='development'||process.env.MOJING_PVE_ADMISSION_PILOT!=='1'||
    enabled!==true||typeof readParty!=='function'||typeof clock!=='function')throw Error('PVE_PILOT_DISABLED')
 const redeemEnabled=enableCollectible===true&&process.env.MOJING_PVE_ADMISSION_PILOT_COLLECTIBLE==='1'
 const bookmarkArt=redeemEnabled?await readFile(new URL('./pve-art/kunlun-bookmark.webp',import.meta.url)):null
 const game=openPveCandidate({enabled:true,slot,readMember,readPet})
 const credentials=new Map()
 const role=principal=>{
  const m=readMember(principal)
  return m?.subject===principal&&m.role==='student'&&m.allowed===true?{account:m.account,cohort:m.cohort,generation:m.generation}:null
 }
 function now(){
  const time=clock()
  if(!Number.isSafeInteger(time)||time<0||time>Number.MAX_SAFE_INTEGER-ttlMs)throw Error('Invalid QA clock')
  return time
 }
 // This method is returned only to the trusted fixture and never called from an HTTP handler.
 function issueFixtureToken(principal){
  game.summary(principal)
  const member=role(principal)
  if(!member)throw Error('Unapproved synthetic member')
  const time=now()
  for(const [token,entry] of credentials)if(entry.expiresAt<=time)credentials.delete(token)
  const token=randomBytes(32).toString('base64url'), expiresAt=time+ttlMs
  credentials.set(token,{principal,member,expiresAt})
  return {token,expiresAt}
 }
 function authorize(req){
  const raw=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization??'')?.[1]
  const row=raw&&credentials.get(raw)
  if(!row||row.expiresAt<=now()){
   if(raw)credentials.delete(raw)
   return fail(401,'SESSION_REQUIRED')
  }
  const current=role(row.principal)
  if(!current||current.account!==row.member.account||current.cohort!==row.member.cohort||current.generation!==row.member.generation){
   credentials.delete(raw)
   return fail(401,'SESSION_REQUIRED')
  }
  return row.principal
 }
 async function body(req){
  if(req.headers['content-type']!=='application/json')return fail(400,'INVALID_INPUT')
  let size=0
  const parts=[]
  for await(const chunk of req){size+=chunk.length;if(size>4096)return fail(400,'INVALID_INPUT');parts.push(chunk)}
  let parsed
  try{parsed=JSON.parse(Buffer.concat(parts).toString('utf8'))}catch{return fail(400,'INVALID_INPUT')}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return fail(400,'INVALID_INPUT')
  return parsed
 }
 const present=(principal,battle,exchange=null)=>({room:battle?.room??null,names:battle?.names??{},summary:game.summary(principal),catalog:game.catalog(principal),receipt:battle?.receipt??null,
  ...(redeemEnabled?{collectible:qaPveCollectible,exchange}:{})})
 const server=createServer({requestTimeout:6000,headersTimeout:6000},async(req,res)=>{
  const authority='127.0.0.1:'+server.address().port, origin='http://'+authority
  const send=(status,value,nonce=null)=>{
   const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Content-Type':nonce?'text/html; charset=utf-8':'application/json; charset=utf-8'}
   if(nonce)headers['Content-Security-Policy']="default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; "+(bookmarkArt?"img-src 'self'; ":"")+"base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
   res.writeHead(status,headers);res.end(nonce?value:JSON.stringify(value))
  }
  try{
   if(req.headers.host!==authority||req.headers.origin&&req.headers.origin!==origin)return fail(403,'SAME_ORIGIN_REQUIRED')
   if(req.method==='GET'&&req.url==='/'){const nonce=randomBytes(16).toString('base64');return send(200,page(nonce,redeemEnabled),nonce)}
   if(redeemEnabled&&req.method==='GET'&&req.url==='/pilot/art/bookmark.webp'){
    res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'})
    return res.end(bookmarkArt)
   }
   if(req.method==='GET'&&req.url==='/pilot/state'){
    const principal=authorize(req)
    return send(200,present(principal,game.resume(principal)))
   }
   if(req.method!=='POST'||!['/pilot/start','/pilot/turn',...(redeemEnabled?['/pilot/redeem']:[])].includes(req.url))return fail(404,'NOT_FOUND')
   if(req.headers.origin!==origin)return fail(403,'SAME_ORIGIN_REQUIRED')
   authorize(req)
   const input=await body(req), principal=authorize(req)
   if(req.url==='/pilot/start'){
    if(Object.keys(input).length!==1||typeof input.stage!=='string'||!/^[a-z][a-z0-9-]{0,47}$/.test(input.stage))return fail(400,'INVALID_INPUT')
    try{return send(200,present(principal,game.admit(principal,input.stage,readParty(principal))))}catch(e){
     if(e?.message==='PVE_QA_ACCESS_DENIED')return fail(401,'SESSION_REQUIRED')
     return fail(409,'ROOM_UNAVAILABLE')
    }
   }
   if(req.url==='/pilot/redeem'){
    if(Object.keys(input).length!==1||input.sku!==qaPveCollectible.sku)return fail(400,'INVALID_INPUT')
    try{
     const exchange=game.purchase(principal,input.sku)
     return send(200,present(principal,game.resume(principal),exchange))
    }catch(e){
     if(e?.message==='PVE_QA_ACCESS_DENIED')return fail(401,'SESSION_REQUIRED')
     return fail(409,'EXCHANGE_REJECTED')
    }
   }
   if(!validTurn(input))return fail(400,'INVALID_INPUT')
   try{return send(200,present(principal,game.turn(principal,input)))}catch(e){
    if(e?.message==='PVE_QA_ACCESS_DENIED')return fail(401,'SESSION_REQUIRED')
    return fail(409,'TURN_UNAVAILABLE')
   }
  }catch(e){
   if(e?.status)return send(e.status,{ok:false,code:e.code})
   if(e?.message==='PVE_QA_ACCESS_DENIED')return send(401,{ok:false,code:'SESSION_REQUIRED'})
   return send(500,{ok:false,code:'PILOT_UNAVAILABLE'})
  }
 })
 try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})}catch(e){game.close();throw e}
 return {url:'http://127.0.0.1:'+server.address().port,issueFixtureToken,close:()=>new Promise((resolve,reject)=>
  server.close(e=>{if(e)reject(e);else{credentials.clear();game.close();resolve()}}))}
}
