import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
const page = readFileSync(new URL('../../docs/previews/mojing-six-tactics-v8.html', import.meta.url),'utf8')
const start = page.indexOf('const resolveSixRound =')
const end = page.indexOf('function lockRound()', start)
assert(start >= 0 && end > start)
import {createHash} from 'node:crypto'
const core = page.slice(start,end)
const comparator = 'b.initiative - a.initiative || a.actor - b.actor'
assert.equal(core.split(comparator).length,2)
const original = runInNewContext(core+'\nresolveSixRound',{structuredClone})
// Separate precommitted tie stream. The pair shares the same positional coin after swapping teams.
const coin = (battleKey,turn,initiative) => createHash('sha256')
  .update(['ties-v1',battleKey,turn,initiative].join('/')).digest()[0]&1
const variants = {}
for(const mode of ['alternating','seeded']){
  const tie=(a,b,pets,{turn,battleKey})=>{
    const preferred=(mode==='alternating' ? (turn-1)%2 : coin(battleKey,turn,a.initiative)) ? 'enemy':'player'
    const rank=i=>Number(pets[i].side!==preferred)
    return rank(a.actor)-rank(b.actor)||a.actor-b.actor
  }
  const modified=core.replace(comparator,'b.initiative - a.initiative || tie(a,b,pets,context)')
    .replace('resolveRound(state, choices)','resolveRound(state, choices, context)')
  variants[mode]=runInNewContext(modified+'\nresolveSixRound',{structuredClone,tie})
}
variants.baseline=original
// Only target selection uses this draw. Slots and draws follow the team when sides swap.
function draw(seed,turn,slot) {
  let n = seed ^ (turn*65537) ^ (slot*131071)
  n = Math.imul(n ^ (n>>>16),0x21f0aaad)
  n = Math.imul(n ^ (n>>>15),0x735a2d97)
  return ((n ^ (n>>>15))>>>0)/2**32
}
function match(seed,swap,builds,policy,mode,battleKey) {
  const sides=['player','enemy']
  const teams=swap?['B','A']:['A','B']
  const sprites=teams.flatMap((team,i)=>[
    {max:78,speed:62,skills:['hit']},
    {max:62,speed:58,skills:['hit',builds[team]]},
    {max:86,speed:48,skills:['hit']},
  ].map((p,j)=>({...p,id:team+j,hp:p.max,shield:0,side:sides[i]})))
  let state={pets:sprites,energy:{player:50,enemy:50}}
  for(let turn=1;turn<=12;turn++){
    const choices=[]
    for(const [i,team] of teams.entries()){
      const allies=state.pets.filter(p=>p.side===sides[i]&&p.hp)
      const foes=state.pets.filter(p=>p.side!==sides[i]&&p.hp)
      const primary=Math.floor(draw(seed,turn,0)*foes.length)
      const weakest=allies.reduce((a,b)=>a.hp/a.max<=b.hp/b.max?a:b)
      for(const pet of allies){
        const support=pet.id===team+'1'
        const move=builds[team]
        const wounded=weakest.hp<weakest.max
        if(support && state.energy[pet.side]>=(move==='heal'?25:15) && (move==='ward'||wounded)){
          choices.push({actor:pet.id,move,target:weakest.id})
        }else{
          const slot=Number(pet.id.slice(-1))
          const target=policy==='focus'?primary:(primary+slot)%foes.length
          choices.push({actor:pet.id,move:'hit',target:foes[target].id})
        }
      }
    }
    const result=variants[mode](state,choices,{turn,battleKey})
    assert.equal(result.ok,true)
    state=result.state
    const hp=teams.map(team=>state.pets.filter(p=>p.id.startsWith(team)).reduce((sum,p)=>sum+p.hp,0))
    if(turn===12||hp.includes(0))return {winner:hp[0]===hp[1]?'draw':teams[hp[0]>hp[1]?0:1],turn}
    for(const side of sides)state.energy[side]=Math.min(100,state.energy[side]+20)
    for(const pet of state.pets)pet.shield=0
  }
}
for (const build of ['ward','heal']) for (const policy of ['focus','spread']) {
  const groups=[]
  for(let group=1; group<=10; group++){
    const ab=[0,0,0], ba=[0,0,0]
    for(let seed=1;seed<=100;seed++){
      const key=createHash('sha256').update('six-tie-expansion-v1/'+group+'/'+seed).digest('hex')
      for(const swap of [false,true]){
        const {winner}=match(seed,swap,{A:build,B:build},policy,'seeded',key)
        const first=swap?'B':'A'
        const counts=swap?ba:ab
        counts[winner===first?0:winner==='draw'?2:1]++
      }
    }
    assert.deepEqual(ab,ba)
    groups.push(ab)
    console.log(JSON.stringify({build,policy,group,ab,ba}))
  }
  const total=[0,1,2].map(i=>groups.reduce((s,g)=>s+2*g[i],0))
  const range=[0,1,2].map(i=>[Math.min(...groups.map(g=>g[i])),Math.max(...groups.map(g=>g[i]))])
  console.log(JSON.stringify({summary:true,build,policy,total,range}))
}
