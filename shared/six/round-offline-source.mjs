// Preserve the independently approved V8 resolver byte-for-byte. Only the server skip check is projected.
export function offlineRoundSource(shared) {
  const open = '  /* offline-default projection start */'
  const close = '  /* offline-default projection end */'
  const first = shared.indexOf(open), last = shared.indexOf(close)
  if (first < 0 || last <= first || first !== shared.lastIndexOf(open) || last !== shared.lastIndexOf(close)) {
    throw new Error('Ambiguous server-only resolver boundary')
  }
  return shared.slice(0, first) +
    "  if (pets.some(p => p.hp && !selected.has(p.id))) return reject('ACTION_REQUIRED')" +
    shared.slice(last + close.length)
}
