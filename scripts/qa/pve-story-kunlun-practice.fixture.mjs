// Shared practice driver for QA only. The boss is still resolved on the real local server.
const hit=(actor,target)=>({actor,move:'hit',target})
const heal=target=>({actor:'p2',move:'heal',target})
const ward=target=>({actor:'p3',move:'ward',target})
export function kunlunBossPractice(room){
 if(room.stage!=='story-boss'||!room.state.pets.find(p=>p.id==='e1')?.skills.includes('cleave'))return null
 if(room.round===1)return [hit('p1','e2'),hit('p2','e2'),ward('p1')]
 if(room.round===2)return [hit('p1','e3'),heal('p1'),ward('p1')]
 if(room.round===3)return [hit('p1','e3'),heal('p1'),hit('p3','e3')]
 if(room.round===4)return [hit('p1','e1'),heal('p3'),hit('p3','e1')]
 if(room.round===5)return [hit('p1','e1'),hit('p2','e1'),ward('p2')]
 return null // finish using the existing driver
}
