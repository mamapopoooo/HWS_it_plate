# Windows release rehearsal: trial-entry candidate
On an isolated Windows host, two separately copied candidate builds were launched using different temporary fixture databases. No customer records, live signing configuration, or external deployment target were used.

| Slot | Candidate | Manifest SHA-256 | Files | Static files |
| --- | --- | --- | ---: | ---: |
| A | `a4aea5a0f2e2e263fc04c0bfa8f15100cbbb5acf` | `4CC01876612EBE1A3523E8D2577613CF3E2BA84839E61B8FAFBE3903F9995EB1` | 1400 | 365 |
| B | `2c6db335c72c03e6a92c5e45d4e4dc186c06d715` | `84B729BDBA5C13C153FB28850171F80A28E2824775856E8637C639FE87268D37` | 1400 | 365 |

The index and manifests differ. Both passed independent loopback checks for health, public config, shop items, and the SHA-256 of each static file. After moving the loopback release selector from A to B, a test-only health 503 was injected. The selector returned to A and all A checks passed again; B stayed intact.

The exact B source also passed the Windows candidate suite (25/25, plus 710/710 unit tests). Its default production frontend does not expose the local roster preview or package the PvE demo. The separately distributed Windows PvE ZIP is a local playtest, not build B.

This verifies isolated packaging and rollback mechanics only. It does not validate production credentials, authorize real student access or rewards, or deploy either candidate.

Expanded isolation canaries cover the local PvE pilot/chunks/assets and local study review, while leaving ordinary production route names alone. Read-only audits passed on the public slot B above and the separately reviewed private synthetic-signing copy (manifest 617EB89664AC877749725B5FE9110970CE4939E49D73B15C94538538BB951817), comparing 408 served or runtime files each. The signer is not opened by this audit. These known markers are a regression boundary, not proof against arbitrary renamed code or evidence of live authorization.
