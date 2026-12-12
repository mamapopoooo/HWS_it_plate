export function emitEvent(state, events, event) {
  const emitted = {
    ...event,
    seq: state.eventCursor + 1,
    turn: state.turn,
    phase: state.phase,
    actionSeq: state.actionCursor,
  }
  const logged = JSON.parse(JSON.stringify(emitted))
  state.log.push(logged)
  state.eventCursor = logged.seq
  events.push(emitted)
  return emitted
}

export function getPublicState(state) {
  const json = JSON.stringify(state, (key, value) => {
    if (key === 'seed' || key === 'rngCursor' || key === 'log') return undefined
    return value
  })
  return JSON.parse(json)
}
