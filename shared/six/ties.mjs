import { createHash } from 'node:crypto'

const hash=(namespace,seed)=>createHash('sha256').update(namespace).update(seed).digest('hex')
export const tieCommitment=seed=>hash('six-qa-tie-commit-v1:',seed)
export function tieFirstForTurn(seed,turn) {
 if(!/^[a-f0-9]{64}$/.test(seed)||!Number.isSafeInteger(turn)||turn<1)throw Error('invalid tie replay')
 const first=parseInt(hash('six-qa-tie-first-v1:',seed).slice(0,2),16)&1
 return (first^(turn-1&1))?'enemy':'player'
}
