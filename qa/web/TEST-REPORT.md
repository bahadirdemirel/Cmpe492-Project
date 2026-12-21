# Historical web validation — 14 December 2026

**Archived evidence for `feature/features`, before the three-song model and
PR #11 revenue distribution.** This report does not describe current main and
its harness is not a current acceptance runner. The original record identified
its branch/date without pinning an exact commit.

Use the [documentation index](../../docs/README.md),
[current requirements summary](../../docs/REQUIREMENTS-STATUS.md) and
[Wiki Test Report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report)
for main `180b0a4`. Current setup uses the root `npm run demo` launcher.

## Recorded results for the historical baseline

These are the results recorded on 14 December, not tests rerun during the
current documentation update.

| Check | Recorded result |
| --- | --- |
| Backend | 48 tests passed, including Suno metadata, authentication, source indexing and bounded Drive relay/ranges |
| Contracts | 30 tests passed for the then-current fixed-slot model, consecutive direct/delegated selection, payouts/refunds, delayed finalization and Suno provenance |
| Frontend | 20 tests passed; lint/build passed with the existing large-bundle advisory |
| Local-chain integration | 11 checks passed on an isolated test environment, including source indexing, listening income, paid/delegated votes, historical metrics and consecutive-slot eligibility |
| Browser | The historical round displayed A=5 votes (3 delegated), B=4, C=2 and selected A/C. Shared-playlist return, delegation controls and chart reads were observed. Global audio reached `readyState=4` with no media error; the browser error log was empty. |

The work removed the earlier server deposit/voting/broadcast model from the web
flow. The API indexed songs and kept account/favorite/playlist metadata; contract
receipts were authoritative for money. Tests recorded full losing-vote refunds,
selected-song uploader income, no repeated payout and concurrent voting/playback.

A development-runtime continuity check recorded unchanged epoch, interval,
balances, nonces, songs, mandates and finalized rounds after a local-only update.
It sent no user payment and did not establish an upgrade path for public-chain
contracts. Current immutable deployments require fresh contracts and matching
API/web/keeper configuration.

## Historical rules superseded by current main

| Rule in this report's baseline | Current main `180b0a4` |
| --- | --- |
| Fixed 600-second default, optional 3600 seconds; 30-second integration fixture | Exactly three whole songs per global round; summed duration, no interval constructor parameter |
| Selection by fitting the time budget; filler could be clipped | Three eligible distinct songs, Golden priority then normal ranking/rotation; no clipping to a fixed slot |
| Consecutive global selections allowed | Immediately preceding global selection excluded |
| Registration burned 0.01 JUKE; listens/votes cost 0.001 JUKE | Registration 10 to treasury, listen 1 to uploader, global vote 1; no application burns |
| Constructor accepted the broadcast interval | Constructor accepts the platform treasury address |
| Member song/owner charts with listen/recency tie-breakers | Personal Vote History; staff song ranking by votes/listens/ID and uploader ranking by JUKE earned |
| No local admission-signing configuration in that web flow | Local rooms have a dedicated membership signer, separate from user funds and treasury |

The historical delegation tests enforced capped, expiring vote authority,
owner-paid JUKE, delegate-paid gas and owner refunds without a general token
allowance. These remain current concepts, but the old tests do not establish
acceptance of newer batch, room, Golden Vote or payment-model changes.

## Historical Suno observations

A public short link resolved to a song page/title and displayed a Suno preview.
Both upload modes detected a 3.20-second public test recording and cleared prior
validation on mode changes; the console was empty. The integration fixture paired
Suno provenance with clearly labelled test audio, not the actual user's recording.
Protected Suno audio was not extracted or rehosted.

That short recording is **not registrable under the current 15–300-second rule**.
Use an authorized recording within current limits and the
[current Suno guide](../../docs/SUNO-IMPORT.md); the old observation is not current
registration or synchronized-playback acceptance.

## Limits and current test entry points

MetaMask extension confirmations were not accepted by this report. Browser reads
and playback were separate from contract/local-chain transactions. No public
network, production keeper or real 24-hour soak was validated.

`qa/web/start-isolated.ps1` and `qa/web/smoke.mjs` still target the old contract
constructor and slot APIs. Do not use them as current-main checks. Follow
[WEB-TESTING](../../docs/WEB-TESTING.md),
[PAYMENT-TESTS](../../docs/PAYMENT-TESTS.md) and the
[current test plan](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Plan).
