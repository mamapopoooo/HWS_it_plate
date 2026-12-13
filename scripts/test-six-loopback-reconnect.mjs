import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sides, fixture, plan, worker } from './qa/six-replay-fixture.mjs'
import http from 'node:http'
import { randomUUID } from 'node:crypto'

test('loopback: authenticated locks, dropped responses and cursor replay', async t=>{
  const db={row:fixture()}
  const submit=worker(db)
  const tokens=new Map(sides.map(side=>['Bearer '+randomUUID(),side]))
  let cut
  const publicView=cursor=>{
    const r=db.row
    return {turn:r.turn,locked:sides.filter(side=>!!r.locks[side]),outcome:r.outcome,
      energy:{player:r.state.energy.player,enemy:r.state.energy.enemy},
      pets:r.state.pets.map(({id,hp,max,shield})=>({id,hp,max,shield})),
      cursor:r.events.length,events:r.events.slice(cursor).map(({seq,turn,kind,actor,target,amount,outcome,reason})=>
        ({seq,turn,kind,actor,target,amount,outcome,reason}))}
  }
  const server=http.createServer(async(req,res)=>{
    const send=(status,obj)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
    const side=tokens.get(req.headers.authorization)
    if(!side)return send(401,{error:'unauthorized'})
    const url=new URL(req.url,'http://localhost')
    if(req.method==='GET'&&url.pathname==='/snapshot'){
      const raw=url.searchParams.get('after')??'0'
      if(!/^\d+$/.test(raw)||Number(raw)>db.row.events.length)return send(400,{error:'cursor'})
      return send(200,publicView(Number(raw)))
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
  let cursor=0
  const seen=[]
  function accept(view){
    for(const event of view.events){
      if(event.seq<=cursor)continue
      assert.equal(event.seq,cursor+1)
      seen.push(event);cursor=event.seq
    }
  }
  assert.equal((await call('unknown','/snapshot')).status,401)
  assert.equal((await call('unknown','/plan',msg('player',1))).status,401)
  assert.equal((await call('player','/plan',msg('enemy',1))).status,400)
  assert.equal((await call('player','/plan',{...msg('player',1),winner:'player'})).status,400)
  for(let turn=1;turn<=2;turn++){
    const a=msg('player',turn), b=msg('enemy',turn)
    assert.equal((await call('player','/plan',a)).data.status,'locked')
    const hidden=await snapshot('enemy',cursor)
    assert.deepEqual(hidden.locked,['player'])
    assert.deepEqual(Object.keys(hidden).sort(),['cursor','energy','events','locked','outcome','pets','turn'])
    assert.deepEqual(hidden.events,[])
    assert(hidden.pets.every(p=>Object.keys(p).sort().join(',')==='hp,id,max,shield'))
    assert(!JSON.stringify(hidden).includes(a.id))
    cut=turn===1?'before_commit':'before_reply'
    await assert.rejects(call('enemy','/plan',b),/fetch failed/)
    const reconnect=await snapshot('player',cursor)
    assert.equal(reconnect.cursor,cursor+(turn===1?0:7))
    assert.deepEqual(reconnect.locked,turn===1?sides:[])
    const receipt=await call('enemy','/plan',b)
    assert.equal(receipt.status,200);assert.equal(receipt.data.seq,turn*7)
    assert.deepEqual(await call('enemy','/plan',b),receipt)
    const delta=await snapshot('player',cursor)
    accept(reconnect);accept(delta);accept(delta)
    assert.equal(cursor,turn*7)
    assert.deepEqual((await snapshot('enemy',cursor)).events,[])
  }
  assert.equal(seen.filter(e=>e.kind==='shield').length,12)
  assert.equal(seen.filter(e=>e.kind==='round_locked').length,2)
  assert.equal((await call('player','/snapshot?after=15')).status,400)
})
