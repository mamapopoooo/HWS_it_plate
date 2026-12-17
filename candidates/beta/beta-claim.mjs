import {createHash} from 'node:crypto';
const opaque = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{16,80}$/.test(v);
const catalogId = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(v);
const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
function collectibles(values, catalog) {
  if (!Array.isArray(values) || values.length > 500 || !(catalog instanceof Set))
    throw new Error('CLAIM_BAD_SNAPSHOT');
  if (!values.every(v => catalogId(v) && catalog.has(v))) throw new Error('CLAIM_BAD_ITEM');
  return [...new Set(values)].sort();
}
// verifiedOwner must come from the trusted server-side teacher verification boundary,
// never from request fields, nicknames or beta session cookies. No writes occur here.
export function planClaim({verifiedOwner, snapshot, catalog, priorReceipt = null}) {
  const {betaId, formalId} = verifiedOwner ?? {};
  if (!opaque(betaId) || !opaque(formalId) || snapshot?.betaId !== betaId)
    throw new Error('CLAIM_OWNER_REQUIRED');
  const claimKey = hash(['mojing-beta-claim-v1',betaId]);
  if (priorReceipt !== null) {
    if (priorReceipt.claimKey !== claimKey || priorReceipt.formalId !== formalId)
      throw new Error('CLAIM_ALREADY_BOUND');
    return {status:'already-claimed',claimKey};
  }
  const assets = {
    petSpecies:collectibles(snapshot.petSpecies,catalog?.petSpecies),
    skins:collectibles(snapshot.skins,catalog?.skins),
  };
  return {status:'planned',claimKey,formalId,assets,digest:hash([claimKey,formalId,assets])};
}
// Actual importer must use a transaction: read/insert receipt with UNIQUE(claimKey),
// apply additive catalog grants, commit receipt and grants together. Do not overwrite assets.
