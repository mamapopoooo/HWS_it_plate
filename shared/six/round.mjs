export const resolveSixRound = (() => {
// One action phase from the six-active v3 prototype. Array order is the roster tie-break.
const moves = {
  hit:    { mode: 'foe', cost: 0,  offset: 0,   value: 18 },
  cleave: { mode: 'all', cost: 20, offset: -14, value: 13 },
  wave:   { mode: 'all', cost: 20, offset: -18, value: 12 },
  heal:   { mode: 'ally', cost: 25, offset: -26, value: 34 },
  ward:   { mode: 'ally', cost: 15, offset: 55, value: 28 },
  bite:   { mode: 'foe', cost: 0, offset: 0, value: 32 },
  thorn:  { mode: 'foe', cost: 0, offset: 0, value: 12 },
  swoop:  { mode: 'foe', cost: 0, offset: 0, value: 10 },
}
const sides = ['player', 'enemy']
const natural = n => Number.isSafeInteger(n) && n >= 0

function resolveRound(state, choices) {
  const reject = code => ({ ok: false, code, state, events: [] })
  const pets = state?.pets
  if (!Array.isArray(pets) || pets.length !== 6 || !sides.every(side =>
    natural(state.energy?.[side]) && pets.filter(p => p?.side === side).length === 3
  )) return reject('STATE_INVALID')
  const byId = new Map()
  for (const [index, pet] of pets.entries()) {
    if (typeof pet.id !== 'string' || !pet.id.trim() || byId.has(pet.id) ||
        !natural(pet.hp) || !natural(pet.max) || pet.max === 0 || pet.hp > pet.max ||
        !natural(pet.shield) || !natural(pet.speed) || !Array.isArray(pet.skills)) return reject('STATE_INVALID')
    byId.set(pet.id, { pet, index })
  }
  if (!Array.isArray(choices)) return reject('ACTION_REQUIRED')
  const selected = new Set()
  const costs = { player: 0, enemy: 0 }
  const queue = []
  for (const choice of choices) {
    const actor = byId.get(choice?.actor)
    if (!actor?.pet.hp || selected.has(actor.pet.id)) return reject('INVALID_ACTOR')
    if (!Object.hasOwn(moves, choice.move) || !actor.pet.skills.includes(choice.move)) return reject('INVALID_MOVE')
    const rule = moves[choice.move]
    const target = byId.get(choice.target)
    if (rule.mode === 'all' ? choice.target != null :
        !target?.pet.hp || (rule.mode === 'ally') !== (actor.pet.side === target.pet.side)) return reject('INVALID_TARGET')
    selected.add(actor.pet.id)
    costs[actor.pet.side] += rule.cost
    queue.push({ actor: actor.index, target: target?.index, move: choice.move, initiative: actor.pet.speed + rule.offset })
  }
  /* offline-default projection start */
  const omitted = pets.filter(p => p.hp && !selected.has(p.id)).map(p => p.id)
  const skipped = arguments[2]?.skippedActors
  if (skipped === undefined ? omitted.length :
    !Array.isArray(skipped) || skipped.length !== omitted.length || new Set(skipped).size !== skipped.length ||
    skipped.some(id => !omitted.includes(id))) return reject('ACTION_REQUIRED')
  /* offline-default projection end */
  if (sides.some(side => costs[side] > state.energy[side])) return reject('ENERGY_INSUFFICIENT')

  queue.sort((a,b) => b.initiative - a.initiative || a.actor - b.actor)
  // Optional DEV caller context; the classic two-argument order remains unchanged.
  const tieFirst = arguments[2]?.tieFirst
  if (sides.includes(tieFirst)) {
    let lead = tieFirst
    for (let start = 0; start < queue.length;) {
      let end = start + 1
      while (end < queue.length && queue[end].initiative === queue[start].initiative) end++
      const group = queue.slice(start, end)
      const a = group.filter(step => pets[step.actor].side === lead)
      const b = group.filter(step => pets[step.actor].side !== lead)
      if (a.length && b.length) {
        const interleaved = []
        for (let i = 0; i < Math.max(a.length, b.length); i++) {
          if (i < a.length) interleaved.push(a[i])
          if (i < b.length) interleaved.push(b[i])
        }
        queue.splice(start, group.length, ...interleaved)
        lead = sides.find(side => side !== lead)
      }
      start = end
    }
  }
  const next = structuredClone(state)
  for (const side of sides) next.energy[side] -= costs[side]
  const events = []
  for (const step of queue) {
    if (sides.some(side => !next.pets.some(p => p.side === side && p.hp))) break
    const actor = next.pets[step.actor]
    const target = next.pets[step.target]
    const rule = moves[step.move]
    const event = { actor: actor.id, move: step.move, initiative: step.initiative }
    if (!actor.hp) events.push({ ...event, kind: 'cancelled' })
    else if (target && !target.hp) events.push({ ...event, kind: 'target_down', target: target.id })
    else if (step.move === 'heal') {
      const amount = Math.min(rule.value, target.max - target.hp)
      target.hp += amount
      events.push({ ...event, kind: 'heal', target: target.id, amount })
    } else if (step.move === 'ward') {
      target.shield += rule.value
      events.push({ ...event, kind: 'shield', target: target.id, amount: rule.value })
    } else {
      const targets = target ? [target] : next.pets.filter(p => p.side !== actor.side && p.hp)
      for (const foe of targets) {
        const absorbed = Math.min(rule.value, foe.shield)
        const loss = Math.min(foe.hp, rule.value - absorbed)
        foe.shield -= absorbed
        foe.hp -= loss
        events.push({ ...event, kind: 'damage', target: foe.id, absorbed, loss, ko: foe.hp === 0 })
      }
    }
  }
  return { ok: true, state: next, events }
}

// Consumers may inspect a copy of an existing rule, never mutate the resolver's table.
Object.defineProperty(resolveRound, 'moveRule', {
  value: (move) => typeof move === 'string' && Object.hasOwn(moves, move) ? { ...moves[move] } : null,
});
return resolveRound;
})();
