# Current web validation — 14 December 2026

Branch: `feature/features`. This update extends the committed direct-wallet model;
the new changes have not been committed or pushed.

| Check | Result |
| --- | --- |
| Backend | 33 tests passed: original API, wallet signatures, read-only on-chain URL index, profile ownership, playlist privacy, removed server payment endpoints |
| Contracts | 28 tests passed: registry/listening/voting/refunds plus capped delegation, unauthorized callers, revocation, expiry, budget persistence, rollback on failure, delegated-owner refunds, cooldown, late finalization and epoch statistics |
| Frontend | 9 tests passed; lint clean; production build successful with the existing >500 kB warning |
| Live local-chain test | All 10 checks passed on isolated API/chain/keeper: wallet login, registry/profile isolation, direct creator payment, direct/delegated paid votes, cap/revocation, playlist privacy, exact wallet refunds, next broadcast slot and historical metrics |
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

The updated contract constructor takes interval and recent-selection cooldown.
Ignition defaults to 600 seconds and one round of cooldown. No Django schema
change is needed. API/web/keeper must use a newly deployed contract together.
The isolated smoke deploys the updated contract with a 30-second interval.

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
