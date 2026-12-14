// QA-only example plans for Five-Tail Court.
const wards=[
 [['cleave',null],['hit','e2'],['ward','p2']],
 [['hit','e2'],['hit','e3'],['hit','e3']],
 [['hit','e1'],['heal','p1'],['ward','p3']],
 [['hit','e1'],['hit','e1'],['hit','e1']],
]
const heals=[
 [['cleave',null],['hit','e2'],['hit','e2']],
 [['cleave',null],['heal','p3'],['hit','e3']],
 [['hit','e1'],['hit','e1'],['hit','e1']],
]
export function zhangeBossPractice(room,shieldOpening=true){
 if(room.stage!=='zhange-boss')return null
 const turn=(shieldOpening?wards:heals)[room.round-1]
 return turn?.map(([move,target],i)=>({actor:'p'+(i+1),move,target}))
}
