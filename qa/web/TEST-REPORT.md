# Current web validation — 14 December 2026

Branch: `feature/features`. Direct-wallet JUKE model; no commit or push made.

| Check | Result |
| --- | --- |
| Backend | 33 tests passed: original API, wallet signatures, read-only on-chain URL index, profile ownership, playlist privacy, removed server payment endpoints |
| Contracts | 20 tests passed: legacy toolchain plus current registry, uploader payments, repeated paid votes, fixed windows, greedy time-budget selection, all affected voter refunds, batch idempotency and 1-hour configuration |
| Frontend | 7 tests passed; lint clean; production build successful with the existing >500 kB warning |
| Live local-chain test | All 8 checks passed on the isolated API/chain/keeper: wallet login, registry/profile isolation, direct creator payment, repeated paid votes, playlist privacy, exact voter refunds and the next global slot |
| Browser | Profile tab and newly created playlist, external URL metadata detection (3.20 seconds), chain-driven voting timer and direct external audio playback verified; HTML audio reported playing with no media error and browser error log was empty |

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
