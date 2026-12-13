import http from 'node:http'
import {randomBytes,randomUUID} from 'node:crypto'
// QA-only localhost listener; auth is supplied explicitly by the isolated test.
import {resolveSixRound} from '../../shared/six/round.mjs'
import {fixture} from './six-replay-fixture.mjs'
import {selectPracticeAiActions} from './six-dev-ai.mjs'
import {tieCommitment,tieFirstForTurn} from './six-dev-ties.mjs'

export function startPractice({enabled=false,accounts=[],lookupAccount,seededTies=false}={}) {
  if (seededTies && process.env.NODE_ENV!=='development') throw Error('seeded practice disabled')
  if (!enabled || process.env.NODE_ENV==='production' || typeof lookupAccount!=='function') throw Error('practice disabled')
  const allowed=new Set(accounts), battles=new Map()
  const server=http.createServer(async(req,res)=>{
    const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value))}
    if(!req.headers.authorization?.startsWith('Bearer ') || req.headers.authorization==='Bearer guest')return send(401,{error:'authentication required'})
    const accountId=lookupAccount(req.headers.authorization)
    if(!accountId)return send(401,{error:'authentication required'})
    if(!allowed.has(accountId))return send(403,{error:'practice account required'})
    const view=b=>({battleId:b.id,rules:b.tie?'six@8f72249+ties-v1':'six@8f72249',participants:b.participants,turn:b.turn,state:b.state,outcome:b.outcome,seq:b.seq,
      ...(b.tie?{tie:{commitment:b.tie.commitment,...(b.outcome?{seed:b.tie.seed}:{})}}:{})})
    const battle=battles.get(accountId)
    if(req.method==='GET' && req.url==='/snapshot')return battle?send(200,view(battle)):send(404,{error:'missing'})
    if(req.method!=='POST'||!['/start','/lock'].includes(req.url))return send(404,{error:'route'})
    try {
      let body=''
      for await(const buf of req){body+=buf;if(body.length>4096)return send(413,{error:'size'})}
      const msg=JSON.parse(body)
      if(req.url==='/start'){
        if(!msg||Array.isArray(msg)||typeof msg!=='object'||Object.keys(msg).length)return send(400,{error:'empty object required'})
        let current=battles.get(accountId)
        if(!current){
          const {state}=fixture()
          for(const pet of state.pets)pet.skills.push('hit')
          // The existing synthetic room exercises mixed AI choices; not official pet loadouts.
          state.pets.filter(p=>p.side==='enemy').forEach((p,i)=>{p.skills=['hit',['ward','heal','cleave'][i]]})
          current={id:randomUUID(),state,participants:state.pets.map(p=>({id:p.id,side:p.side})),turn:1,outcome:null,seq:0,receipts:new Map()}
          if(seededTies){
            const seed=randomBytes(32).toString('hex')
            current.tie={seed,commitment:tieCommitment(seed)}
          }
          battles.set(accountId,current)
        }
        return send(200,view(current))
      }
      const b=battles.get(accountId)
      if(!b||msg.battleId!==b.id)return send(404,{error:'missing'})
      if(Object.keys(msg).sort().join()!=='actions,battleId,id,turn'||typeof msg.id!=='string'||!msg.id.length||msg.id.length>128||!Array.isArray(msg.actions))return send(400,{error:'plan format'})
      const signature=JSON.stringify([msg.turn,msg.actions])
      const prior=b.receipts.get(msg.id)
      if(prior)return prior.signature===signature?send(200,prior.reply):send(409,{error:'conflicting retry'})
      if(b.outcome||msg.turn!==b.turn)return send(409,{error:'closed turn'})
      const living=side=>b.state.pets.filter(p=>p.side===side&&p.hp>0)
      if(msg.actions.some(a=>!a||Object.keys(a).sort().join()!=='actor,move,target'||!living('player').some(p=>p.id===a.actor)))return send(400,{error:'invalid player action'})
      const bot=selectPracticeAiActions(b.state)
      if(!bot)return send(400,{error:'AI_PLAN_UNAVAILABLE'})
      const tie=b.tie?{tieFirst:tieFirstForTurn(b.tie.seed,b.turn)}:undefined
      const result=resolveSixRound(b.state,[...msg.actions,...bot],tie)
      if(!result.ok)return send(400,{error:result.code})
      b.state=result.state
      const totals=['player','enemy'].map(side=>living(side).reduce((sum,p)=>sum+p.hp,0))
      b.seq+=result.events.length
      if(totals.includes(0)||b.turn===12){
        b.outcome=totals[0]===totals[1]?'draw':totals[0]>totals[1]?'player':'enemy'
        b.seq++
      }else{
        b.turn++
        for(const side of ['player','enemy'])b.state.energy[side]=Math.min(100,b.state.energy[side]+20)
        for(const p of b.state.pets)p.shield=0
      }
      const reply={turn:msg.turn,seq:b.seq,outcome:b.outcome,events:result.events}
      b.receipts.set(msg.id,{signature,reply});return send(200,reply)
    }catch{return send(400,{error:'invalid message'})}
  })
  return new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',()=>ok(server)))
}
