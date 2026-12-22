# Web requirements status

**Implementation baseline:** [main `180b0a4`](https://github.com/bahadirdemirel/Cmpe492-Project/commit/180b0a4df36add7c86630008b1a6ee354a3e157b),
after PR #11, 21 December 2026. This file is a short summary of the implemented scope.
For the numbered requirements and the design/test mapping,
[Wiki Requirements 2.1](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements)
and [Traceability](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements-Traceability)
are authoritative. An implemented feature is not the same as a feature whose manual acceptance is complete.

## Implemented web scope

| Need | Current behavior | Requirement group |
| --- | --- | --- |
| Account and wallet | Sign-in by password or ownership signature, wallet linking and payment directly from the wallet. No user spending balance or deposit on the server. | 1.1.2–1.1.3 |
| Song registration by URL | Public audio URL and a duration of 15–300 seconds; the Suno source link is stored separately, and Drive audio plays through a bounded relay. New web audio files are not stored on the server. | 1.1.4, 1.2.5 |
| Individual listening | The confirmed 1 JUKE goes directly to the registered uploader; it does not change the global/local timeline. | 1.1.5 |
| Favorites and playlists | Favorites, private/shareable playlists with a saved order, and return to the shared list after sign-in. | 1.1.6 |
| Vote draft from favorites | Quantity, paying wallet and target round are saved; the batch purchase is atomic. A draft for an old round requires explicit review for the new target. | 1.1.6.9–1.1.6.11 |
| Normal global vote | A wallet can buy several votes for several songs. Each vote's 1 JUKE goes to escrow; proceeds for selected songs go to the uploader, and the full amount for unselected songs returns to the payer. | 1.1.7, 1.2.4 |
| Delegation | A revocable right to cast normal votes, with a cumulative per-round limit and an expiry round. JUKE comes from the owner and gas from the delegate; refunds go to the owner. | 1.1.8 |
| Global broadcast | Each round is exactly three songs; their durations are added up. The next round is voted on while the current round plays; voting closes 15 seconds before the end. At least six songs are needed to start. | 1.1.9, 1.2.3 |
| Repeats and selection | Songs of the previous round cannot be selected in the immediately following round. A Golden song, if any, takes first place; the remaining places are filled by normal votes and then by rotation. On equal normal votes, the song voted for first wins. | 1.1.7.6, 1.2.3 |
| Golden Vote | One per target round; of the 10 JUKE, 1 goes to the uploader and 9 to the platform immediately. It adds no normal votes and cannot be delegated; the same wallet must skip one target round. | 1.1.11 |
| Profile and history | Uploads/playlists, personal global/local Vote History and real wallet activity. Delegator and payer are distinguished; event descriptions do not duplicate transfers. | 1.1.10 |
| Local jukebox | Opened once for 100 JUKE, with joining by code/link and free live listening. The owner sets the playlist, 1–5-song rounds, a whole-number vote price (0 = free), limits and repeats. | 1.1.12 |
| Local member and session management | Member removal, re-admission, leaving, pause/restart and permanent closing. Pending votes are refunded at the old session's price; past votes and limit usage are preserved. | 1.1.12.10–1.1.12.16 |
| Staff panel | Separate access, broadcast/transaction/income monitoring, global/local separation and explicitly enabled local demo bot control. Staff do not link a wallet or join a local room through the application. | 1.1.13 |
| Broadcast continuity | A chain timeline and, for a late keeper, a read flow that uses the same rotation. Payouts/refunds and opening new votes still depend on settlement through chain transactions. | 1.1.9.8, 2.7 |

## Fees and responsibilities

| Action | JUKE | Recipient |
| --- | --- | --- |
| Registration | 10 | Platform treasury |
| Individual listen | 1 | Registered uploader |
| Normal global vote | 1 per vote | After escrow, the uploader, or a full refund to the payer |
| Golden Vote | 10 | Immediately 1 to the uploader + 9 to the treasury |
| Opening a local room | 100, once | Platform treasury |
| Local vote | Whole number chosen by the owner; 0 = free | After escrow, the uploader, or a full refund to the payer |

Application fees do not burn JUKE; ERC-20 precision remains 18 decimals.
Native gas is separate. Before a payment, the current fee model is checked and the
result is cached per deployment; an old fee model does not disable free broadcast,
balance reads or admin reads. Old contracts are not upgraded; for the new model the
global and local contracts are redeployed together and the API/web/keeper addresses
are matched.

## Rankings and the limits of the official definition

Members have a personal **Vote History**; the previous **Round History And Charts**
screen was replaced in PR #10. In the staff panel, songs are ranked by total normal
votes, then by paid listens and, for a final tie, by ascending song ID; uploaders are
ranked by the JUKE they earned. Delegated votes are counted once in the normal vote
total. Per-round votes, delegated votes, listens and registration time can be read
from the contract.

This is not a claim that the general song/owner ranking based on recency/engagement
and the periodic member charts expected in the
[official project definition](https://github.com/bouncmpe/capstone/issues/38) are
fully implemented. The current scope and changes to earlier decisions are in the
**Version Changes** section of the wiki requirements. No extra reward pool or new
ranking formula is presented as implemented.

## Validation and open work

The [CI run](https://github.com/bahadirdemirel/Cmpe492-Project/actions/runs/50885377777)
for main `180b0a4` verifies 94 backend, 65 contract and 65 frontend tests, frontend
lint/build and migration consistency. **224 tests are not a coverage percentage or
full browser acceptance.** Editing these documents does not produce a new
application test result.

Open work includes: full SC-01–SC-10, the new fees and Golden Vote MetaMask/audio
acceptance on a new deployment; real 24-hour operation; large history queries and a
browser matrix; production network/hosting/keeper/backup and operational security
acceptance. For status, use the [Wiki Test Report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report)
and the [Roadmap](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Milestones-Roadmap).

Mobile is an earlier prototype that has not been brought to the current web scope.
Raw MP3 upload, QR invitations, separate commercial accounts, an extra reward pool
and a separate promotion product are not part of the current web scope. Local rooms
and Golden Vote are implemented.

Current usage/test links are in the [documentation index](README.md). Fixed 10/60-minute
selection that fits songs into a time budget belongs to the old version; it is not a
valid deployment setting. Old QA records must not be used in place of current
acceptance results.
