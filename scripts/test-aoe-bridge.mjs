import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sides, fixture, worker } from './qa/six-replay-fixture.mjs'
import http from 'node:http'
import { randomUUID } from 'node:crypto'

import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
const toolsHome=process.env.MOJING_PLAYWRIGHT_ROOT
const nodeRequire=toolsHome?createRequire(resolve(toolsHome,'package.json')):createRequire(import.meta.url)
const { chromium }=nodeRequire('playwright-core')
const plan=side=>[0,1,2].map(i=>side==='player'&&i===0?{actor:'player0',move:'cleave',target:null}:{actor:side+i,move:'ward',target:side==='enemy'?'enemy0':side+i})
test('AoE bridge: authenticated locks, dropped responses and cursor replay', async t=>{
  const db={row:fixture()}
  for(const p of db.row.state.pets){p.hp=p.max=80;p.skills=p.id==='player0'?['cleave']:['ward']}
  db.row.turn=10
  db.row.state.energy={player:95,enemy:80}
  const submit=worker(db,plan)
  const tokens=new Map(sides.map(side=>['Bearer '+randomUUID(),side]))
  let cut
  const publicView=cursor=>{
    const r=db.row
    return {turn:r.turn,locked:sides.filter(side=>!!r.locks[side]),outcome:r.outcome,
      energy:{player:r.state.energy.player,enemy:r.state.energy.enemy},
      pets:r.state.pets.map(({id,hp,max,shield})=>({id,hp,max,shield})),
      cursor:r.events.length,events:r.events.slice(cursor).map(({seq,turn,kind,actor,target,amount,outcome,reason,move,absorbed,loss,ko})=>
        ({seq,turn,kind,actor,target,amount,outcome,reason,...(kind==='damage'?{move,absorbed,loss,ko}:{})}))}
  }
  const server=http.createServer(async(req,res)=>{
    const send=(status,obj)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
    const side=tokens.get(req.headers.authorization)
    if(!side)return send(401,{error:'unauthorized'})
    const url=new URL(req.url,'http://localhost')
    if(req.method==='GET'&&url.pathname==='/snapshot'){
      const raw=url.searchParams.get('after')??'0'
      if(!/^\d+$/.test(raw)||Number(raw)>db.row.events.length)return send(400,{error:'cursor'})
      const payload=publicView(Number(raw))
      // Bounded QA transport faults. Normal snapshots still contain whole committed rounds.
      if(url.searchParams.has('limit')){
        const limit=Number(url.searchParams.get('limit'))
        if(!Number.isSafeInteger(limit)||limit<1||limit>100)return send(400,{error:'limit'})
        payload.events=payload.events.slice(0,limit)
      }
      if(url.searchParams.get('reverse')==='1')payload.events.reverse()
      return send(200,payload)
    }
    if(req.method!=='POST'||url.pathname!=='/plan')return send(404,{error:'route'})
    try{
      let body=''
      for await(const buf of req){body+=buf;if(body.length>4096)return send(400,{error:'size'})}
      const msg=JSON.parse(body)
      assert.deepEqual(Object.keys(msg).sort(),['actions','id','turn'])
      assert(Number.isSafeInteger(msg.turn)&&msg.turn>0&&typeof msg.id==='string'&&msg.id.length>0&&msg.id.length<=128)
      assert.deepEqual(msg.actions,plan(side))
      const fault=cut
      cut=undefined
      const receipt=submit(side,msg.turn,msg.id,msg.actions,fault)
      return send(200,receipt)
    }catch(e){
      if(['before_commit','before_reply'].includes(e.message))return res.destroy()
      return send(400,{error:'invalid plan'})
    }
  })
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok))
  t.after(()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()}))
  const origin='http://127.0.0.1:'+server.address().port
  const token=side=>[...tokens].find(([,s])=>s===side)?.[0]??'invalid'
  const call=async(side,path,body)=>{
    const response=await fetch(origin+path,{method:body?'POST':'GET',headers:{Authorization:token(side)},signal:AbortSignal.timeout(3000),body:body&&JSON.stringify(body)})
    return {status:response.status,data:await response.json()}
  }
  const msg=(side,turn)=>({turn,id:'private-'+side+'-'+turn,actions:plan(side)})
  const snapshot=async(side,seq)=>{const r=await call(side,'/snapshot?after='+seq);assert.equal(r.status,200);return r.data}
  const browser=await chromium.launch({channel:'msedge'})
  t.after(()=>browser.close())
  const page=await browser.newPage()
  await page.route('**/*',r=>{
    if(r.request().url()===origin+'/arena')return r.fulfill({path:fileURLToPath(new URL('../docs/previews/mojing-six-tactics-v8.html',import.meta.url)),contentType:'text/html; charset=utf-8'})
    if(r.request().url().startsWith(origin+'/snapshot?'))return r.continue()
    return r.abort()
  })
  await page.goto(origin+'/arena')
  await page.evaluate(({initial,bearer})=>{
    const ids=new Map(initial.pets.map((p,i)=>[p.id,pets[i].id]))
    for(const v of initial.pets)Object.assign(pick(ids.get(v.id)),{hp:v.hp,max:v.max,shield:v.shield})
    turn=initial.turn;energy=initial.energy.player;enemyEnergy=initial.energy.enemy;render()
    let seq=0
    window.replay=async (after, shape={})=>{
      const query=new URLSearchParams({after:String(after),...shape})
      const res=await fetch('/snapshot?'+query,{headers:{Authorization:bearer},redirect:'error'})
      if(!res.ok)throw Error('HTTP '+res.status)
      const snap=await res.json()
      const events=snap.events.filter(e=>e.seq>seq)
      if(!events.length)return []
      const guard=ok=>{if(!ok)throw Error('invalid public batch')}
      // This fixture consumes only a whole committed round; reject a partial first action.
      const terminal=events.at(-1).kind==='finished'
      guard(!result && snap.turn===(terminal?turn:turn+1) && events[0].kind==='round_locked' && events.at(-1).seq===snap.cursor)
      if(terminal) {
        const winner=events.at(-1)
        guard(turn===12 && winner.turn===turn && winner.seq===seq+events.length &&
          winner.reason==='turn_limit' && winner.outcome==='player' && winner.outcome===snap.outcome &&
          Object.keys(winner).sort().join(',')==='kind,outcome,reason,seq,turn')
      } else guard(snap.outcome===null)
      const groups=[],actors=new Set()
      for(const [i,e] of events.slice(0,terminal?-1:events.length).entries()){
        guard(e.seq===seq+i+1 && e.turn===turn)
        const fields=e.kind==='round_locked'?[]:e.kind==='shield'?['actor','target','amount']:['actor','target','move','absorbed','loss','ko']
        guard(Object.keys(e).sort().join()===['seq','turn','kind',...fields].sort().join())
        if(i===0)continue
        const actor=ids.get(e.actor),target=ids.get(e.target)
        guard(actor&&target)
        const move=e.kind==='shield'?'ward':'cleave'
        if(move==='ward')guard(team(actor)===team(target)&&e.amount===28)
        else guard(e.kind==='damage'&&e.move==='cleave'&&actor==='p1'&&team(target)==='e'&&
          [e.absorbed,e.loss].every(x=>Number.isSafeInteger(x)&&x>=0)&&e.absorbed+e.loss===13&&e.ko===false)
        let step=groups.at(-1)
        if(step?.actor!==actor){guard(!actors.has(actor));actors.add(actor);step={actor,move,events:[]};groups.push(step)}
        guard(step.move===move&&!step.events.some(v=>v.target===target))
        step.events.push({...e,actor,target,move})
      }
      const casts=[]
      guard(groups.length===6 && groups.every(g=>g.events.length===(g.move==='cleave'?3:1)))
      for(const step of groups){
        effects={};log.unshift(action(step));render()
        await new Promise(requestAnimationFrame)
        casts.push({move:step.move,cast:document.querySelectorAll('#arena [data-effect="cast"]').length,targets:step.events.map(e=>e.target)})
      }
      for(const v of snap.pets){
        const p=pick(ids.get(v.id));guard(p.hp===v.hp&&(terminal?p.shield===v.shield:v.shield===0));p.shield=v.shield
      }
      turn=snap.turn;energy=snap.energy.player;enemyEnergy=snap.energy.enemy;effects={};now=null;seq=snap.cursor
      if(terminal)result='Turn limit: player wins'
      render()
      return casts
    }
  },{initial:publicView(0),bearer:token('player')})
  assert.equal((await call('player','/plan',{...msg('player',10),winner:'player'})).status,400)
  assert.equal((await call('player','/plan',msg('enemy',10))).status,400)
  for(let turn=10;turn<=12;turn++){
    const cursor=db.row.events.length
    assert.equal((await call('player','/plan',msg('player',turn))).data.status,'locked')
    const hidden=await snapshot('enemy',cursor)
    assert.deepEqual(hidden.locked,['player']);assert.deepEqual(hidden.events,[])
    assert.deepEqual(Object.keys(hidden).sort(),['cursor','energy','events','locked','outcome','pets','turn'])
    const b=msg('enemy',turn)
    if(turn===12){
      cut='before_reply'
      await assert.rejects(call('enemy','/plan',b),/fetch failed/)
      assert.equal((await snapshot('player',cursor)).outcome,'player')
    }
    assert.deepEqual((await call('enemy','/plan',b)).data,{turn,status:'committed',seq:(turn-9)*9+(turn===12?1:0)})
    const before=await page.evaluate(()=>({
      hp:pets.map(p=>p.hp),shield:pets.map(p=>p.shield),energy,turn,logs:log.length,
      activeFx:document.querySelectorAll('#arena [data-effect="cast"]').length
    }))
    for(const broken of [
      {after:cursor,shape:{limit:'7'}}, // first page of the 9-event round
      {after:cursor+1,shape:{}},        // lock marker missing
      {after:cursor,shape:{reverse:'1'}},
    ]){
      await assert.rejects(page.evaluate(({after,shape})=>replay(after,shape),broken),/invalid public batch/)
      assert.deepEqual(await page.evaluate(()=>({
        hp:pets.map(p=>p.hp),shield:pets.map(p=>p.shield),energy,turn,logs:log.length,
        activeFx:document.querySelectorAll('#arena [data-effect="cast"]').length
      })),before)
    }
    const casts=await page.evaluate(c=>replay(c),cursor)
    const aoe=casts.filter(g=>g.move==='cleave')
    assert.deepEqual(aoe,[{move:'cleave',cast:1,targets:['e1','e2','e3']}])
    assert.deepEqual(await page.evaluate(c=>replay(c),cursor),[])
    const state=await page.evaluate(()=>({hp:pets.slice(3).map(p=>p.hp),shield:pets.map(p=>p.shield),energy,enemyEnergy,turn,logs:log.length}))
    const rounds=turn-9
    if(turn===12){
      assert.equal(await page.locator('#message').innerText(),'Turn limit: player wins')
      assert.equal(await page.locator('#arena figure.pet:visible').count(),6)
      assert.deepEqual(state,{hp:[80,41,41],shield:[0,28,28,71,0,0],energy:35,enemyEnergy:35,turn:12,logs:18})
      assert.equal((await call('player','/plan',msg('player',13))).status,400)
      assert.deepEqual((await snapshot('player',db.row.events.length)).events,[])
      assert.equal(db.row.events.filter(e=>e.kind==='finished').length,1)
    } else assert.deepEqual(state,{hp:[80,80-13*rounds,80-13*rounds],shield:Array(6).fill(0),energy:95-5*rounds,enemyEnergy:80,turn:turn+1,logs:6*rounds})
    console.log(JSON.stringify({resolvedTurn:turn,seq:db.row.events.length,aoe,state}))
  }
})
