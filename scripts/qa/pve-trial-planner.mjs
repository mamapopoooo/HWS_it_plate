// QA-only pure decision; neither a wallet nor a production settlement service.
export function planGrowth({ lookupResult, trialRules, clearedTrials }, account, { eventId } = {}) {
  if (typeof eventId !== 'string' || eventId.trim().length === 0) return null
  const result = lookupResult(eventId)
  if (!result || result.eventId !== eventId || result.accountId !== account.id ||
      result.completed !== true || !['win', 'loss', 'draw'].includes(result.outcome) ||
      !['ordinary', 'trial'].includes(result.mode) || !Array.isArray(result.participants)) return null
  const byId = new Map(account.pets.map(p => [p.id, p]))
  const pets = [...new Set(result.participants)].map(id => byId.get(id)).filter(Boolean)
  if (pets.length === 0) return null
  const ordinary = pets.map(pet => pet.id)
  const trial = result.mode === 'trial' && result.outcome === 'win' ? trialRules.get(result.trialId) : undefined
  if (!trial) return { ordinary, firstClear: null, qualifiedForms: [] }
  const eligible = pets.filter(p => p.role === trial.role && p.stage + 1 === trial.stage)
  if (eligible.length === 0) return { ordinary, firstClear: null, qualifiedForms: [] }
  return {
    ordinary,
    firstClear: clearedTrials.get(account.id)?.has(result.trialId) ? null : {
      trialId: result.trialId, perPet: 30, pets: ordinary,
    },
    // This is a trial qualification only. The level and art checks still gate the actual form.
    qualifiedForms: eligible.map(p => ({ petId: p.id, stage: trial.stage })),
  }
}

export const trialRules = new Map([
  ['first-guard', { role: 'guard', stage: 2 }],
  ['second-guard', { role: 'guard', stage: 3 }],
])
