# Historical PR #2 feature test report

**Archived prototype evidence:** tested on 21 October 2026 against
[PR #2](https://github.com/bahadirdemirel/Cmpe492-Project/pull/2), commit
[`3c66510`](https://github.com/bahadirdemirel/Cmpe492-Project/commit/3c66510a3eca9b2bdaf13f6bee4aa91259691a51).
The prices, burn behavior, file player and code locations below belong to that
baseline. They are not current setup instructions or acceptance results.

For main `180b0a4`, use the [documentation index](../../docs/README.md) and
[Wiki Test Report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report).
Current registration is 10 JUKE to treasury, individual listening 1 JUKE to the
registered uploader, and no application payment burns JUKE. The active web flow
uses external audio URLs and `CommunityJukebox.listen`; the retained file-payment
prototype is a separate compatibility path.

## Results recorded for the historical baseline

| Check | Recorded result | Scope |
| --- | --- | --- |
| Django suite | 20 passed | Account/auth, wallet normalization, imported tracks, protected media, payment receipts, play ownership, duplicate confirmations, RPC errors and signed streams |
| Hardhat suite | 10 passed | Test-token faucet/transfers, historical payment burn/event, backend event signature and starter Jukebox payment/withdrawal |
| Local API and blockchain | 27 passed, 1 failed | Health, auth, CORS, library, reservation, receipts, old token burn, audio streaming, replay, transaction reuse and logout |
| Frontend lint | Passed | Oxlint |
| Frontend build | Passed with advisory | Historical largest chunk 536.66 kB, above the 500 kB advisory threshold |
| Browser/MetaMask/audio acceptance | Pending | No browser was connected for this run |

These counts are historical test cases, not feature counts or coverage
percentages. Local-chain receipts and mocked backend receipts exercised different
layers. Receiving audio bytes did not demonstrate browser decoding/playback.
The recorded build used locally installed dependencies rather than a fresh
installation of the committed lockfile.

## Historical failure retained: signed stream could be replayed

The prototype described one payment buying one listen. After a confirmed
purchase, requesting its signed `stream_url` twice returned HTTP 200 and the
same complete audio, with no second payment. The signed URL also acted as a
bearer credential during its lifetime.

At that baseline, `backend/music/views.py::stream_play` checked signature, age
and payment and then reopened the file without consuming streaming permission.
Hiding seek/replay controls in the frontend did not enforce a one-use server
stream. The original check named `A paid stream URL cannot be replayed
(one-payment-one-listen requirement)` failed; the archived
[results.json](results.json) retains the recorded outcome and test receipts.

This finding has not been relabelled as fixed. The current repository explicitly
retains the signed-stream replay/reissue limitations for the legacy prototype.
Current URL-based web playback is an interface payment rule rather than DRM;
public media can be accessed outside the app. See
[root legacy compatibility](../../README.md#legacy-compatibility),
[mobile playback notes](../../mobile/README.md#4-wallet-and-playback) and
[wiki limitations](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Security-and-Limitations).

## Historical harness and current replacement

`qa/pr2/smoke.mjs` exercised the old imported-file/token-burn flow, created QA
users/wallets and left transactions in the local test environment. Its original
browser checklist expected a 0.001 JUKE payment and a balance change from
1000 to 999.999; those expectations are obsolete. The harness has not been
ported to the current registry/fee model and must not be run as a main acceptance
check. This documentation update does not rerun it or change `results.json`.

For current automation, use the commands in [README Checks](../../README.md#checks).
For wallet cancellation, pending receipt recovery, nonce/network switching and
audible playback, follow [WEB-TESTING](../../docs/WEB-TESTING.md),
[PAYMENT-TESTS](../../docs/PAYMENT-TESTS.md) and
[DEMO-GUIDE](../../docs/DEMO-GUIDE.md). Current manual results must name their own
commit/deployment rather than completing the historical PR #2 checklist.
