# Current web validation — 14 December 2026

Branch: `feature/features`. This update extends the direct-wallet model with
Suno/Drive audio support, consecutive-slot voting, wallet recovery guidance and demo tooling.

| Check | Result |
| --- | --- |
| Backend | 48 tests passed, including guarded Suno metadata, authentication, source indexing and the bounded public Drive audio relay with byte-range support |
| Contracts | 30 tests passed, including consecutive-slot direct/delegated votes, repeated creator payments, delayed finalization, continuous filler and Suno provenance |
| Frontend | 20 tests passed; lint clean; production build successful with the existing >500 kB warning |
| Live local-chain test | All 11 checks passed again on isolated ports 18020/18565, including Suno indexing, listening income, paid/delegated voting, selection/refunds, historical metrics and next-round eligibility of selected songs |
| Browser | Historical round 1 showed A=5 votes (3 delegated), B=4, C=2, selected A/C and the owner aggregate; delegation controls, authenticated shared-playlist listen/vote controls, guest sign-in and return to the same playlist verified; global audio played with paused=false, readyState=4 and no media error, then stopped; browser error log empty |

The old deposit, server payment-operation and server voting/broadcast models have
been removed from the current web flow. Migrations remove the previous feature's
obsolete tables and keep accounts, songs, favorites and playlists. The new metadata
index is read from contract state. It holds no hosted audio and is not a financial ledger.

Contract tests cover both voters receiving full JUKE refunds when their song loses,
successful vote funds reaching the uploader, a repeated payout call not paying twice,
and the next voting window running while the previous selected music plays.

The 10-minute default is a constructor deployment parameter; 1-hour behavior is
tested independently. The isolated smoke uses 30 seconds so refund completion can
be observed during development. A keeper sends permissionless finalization and
bounded payout transactions; no backend signing key is stored.

Public audio links remain accessible outside the UI. Selected-vote proceeds currently
pay creators; URL registration retains the earlier 0.01 JUKE burn fee. Global filler
can be cut at fixed boundaries. These choices and the manual MetaMask acceptance
steps are documented in [the test guide](../../docs/WEB-TESTING.md).

The updated contract constructor takes only the interval, defaulting to 600 seconds.
Songs may receive direct/delegated votes and be selected in consecutive slots,
including when previous-round finalization is delayed. Migration 0006 adds
the read-only source URL index. API/web/keeper must use a newly deployed contract together.
The isolated smoke deploys the updated contract with a 30-second interval.

The active loopback demo at web 15183 / RPC 18555 was updated with Hardhat's
development-only code replacement. The previous runtime was backed up and matched
against its compiler output; inheritance, stored fields and struct/enum layouts
were compared before updating. Epoch, interval, balances, wallet nonces, songs,
mandates and finalized rounds remained equal afterwards. All three songs accepted
vote gas estimation in round 9, including A selected in round 8. No user payment
was sent by this check. Public-chain deployments still require a new deployment.

Delegation grants only a capped, expiring right to buy votes from the owner's
wallet; the delegate pays gas. It grants no ERC20 transfer allowance. Direct
and delegated votes share the same owner refund identity. Revocation/renewal
does not reset spent votes within a round. Song/owner charts include delegated
votes exactly once, with paid-listen and recency tie-breakers; broadcast selection
still uses descending total votes and the existing first-vote tie-breaker.

MetaMask extension confirmations remain a manual acceptance step. The in-app
browser has no injected wallet, so browser checks covered rendering, navigation,
history reads and disabled-action behavior; financial behavior was checked by
contract tests and real local-chain transactions. No public-network deployment,
production keeper setup or long-running 24-hour soak test was performed.

Suno import browser checks resolved the user's real short link to its song URL,
filled the title, rendered Suno's iframe, rejected a Suno page in the audio URL
field, and detected 3.20 seconds from public test audio in both upload modes.
Switching modes cleared the prior source and duration. Console errors were empty.
Suno's real protected audio was not extracted or rehosted. QA registered clearly
labelled test audio with Suno provenance to check the protocol; the user's actual
recording still needs its authorized playable audio URL. See [Suno import checks](../../docs/SUNO-IMPORT.md).
