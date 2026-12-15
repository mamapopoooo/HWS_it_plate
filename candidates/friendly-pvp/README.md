# Friendly PvP release candidate (not shipped)

This directory is outside the Windows release packager's copied roots. Nothing here is mounted by the application. Do not move these files into a shipped tree or wire them into the app without the separate friendly-pilot approval and release review.

Windows local regression: `node scripts/qa/friendly-pvp-service.check.mjs`. The fixture uses fictional students and no app signer, and its results do not authorize deployment or real accounts.

The Express candidate transport (`friendly-http-router.mjs`) only serves requests when the host supplies an approved pilot, the authoritative service, and a per-session capability provider. An unconfigured mount returns 404 and never calls the providers. It sends private, no-store JSON and does not accept a player identity from the request body.

The existing regression runs that transport on Windows loopback: two synthetic users agree to one invitation, save their own commands, and confirm a shared round. First confirmation alone commits no round; the second commits exactly one. Rank, classroom points, and study balance are unchanged. Restart and immutable roster checks use the same candidate service. The normal Web app still reports both modes closed and does not mount this transport.

Before a pilot: do not promote the synthetic providers. The application needs confirmed class/term scope, active account and contact visibility checks, a server-owned selection and approved catalog, a trusted request origin, and a separate approved pilot rollout.

Optional Windows Edge end-to-end: set `MOJING_CANDIDATE_OWNED_DISPLAY=1` and `MOJING_CANDIDATE_SAME_TAB=1` and run `node scripts/qa/friendly-own-team-simultaneous.check.mjs`. The synthetic invitation lobby uses the candidate Express transport. A second room exercises the pet, skill, target and confirm controls through that same transport, followed by browser reload. In the normal build these HTML screens are not mounted.

A contact lookup must use the host's issued-code and pair-permission providers for the approved campus and term. It never lists students. The candidate HTTP transport also requires the matching `allowNewRoom` policy to the service as well; recheck current pair permission when the recipient accepts a pending invitation. This does not change an already committed room. The tests use synthetic providers and do not define a real contact-issuance or student enrollment policy.

At the friendly round deadline, only confirmed orders can execute; an unconfirmed draft is not a submitted order. A restart past the deadline keeps the original cutoff and settles once. Test with node scripts/qa/friendly-terminal-handles.check.mjs. Ranked timeout behavior is unchanged.
