# Web setup and acceptance tests

This guide is for the current web application. The main source for setup is the
[README](../README.md#setup); details of fee and balance checks are in
[PAYMENT-TESTS.md](PAYMENT-TESTS.md).

## 1. Preparing the environment

1. Complete the first-time dependencies and backend migrations according to the README.
2. For a quick five-account environment, run `npm.cmd run demo` in the repository root.
   The [Demo guide](DEMO-GUIDE.md) explains the accounts, passwords, wallet mapping and
   the automatic opening scenario. Use the addresses from the startup output.
3. In a separate setup, deploy the global contract with the platform treasury parameter;
   give the API, web client and keeper the same contract address/RPC. For local room
   tests, also configure the local contract and the membership signer according to
   [LOCAL-JUKEBOX.md](LOCAL-JUKEBOX.md). Earlier contract deployments do not gain the new fees.
4. For manual finance tests, pause the bots and wait for the fixed second-round
   scenario to finish. Record the starting balances, the target round and the
   transaction hashes.

## 2. Current rules

| Action | Fee and distribution |
| --- | --- |
| Song registration | 10 JUKE → platform treasury |
| Individual listen | 1 JUKE → registered uploader |
| Normal global vote | 1 JUKE/vote → escrow → the uploader if selected; a full refund if not |
| Golden Vote | 10 JUKE → immediately 1 to the uploader + 9 to the platform |
| Opening a local room | 100 JUKE once → platform |
| Local vote | Whole-number JUKE set by the owner (0 = free); the same payout/refund principle |

Fees do not burn JUKE. Native gas is separate; the live broadcast is free. No user
deposit is held on the server; the pending balance of votes is in the contract escrow.

The global broadcast starts with at least six registered songs. Each round plays
**exactly three songs**; the round's length is the total length of these songs. Songs
must be 15–300 seconds long. Votes for the next round are cast during the current
round, and voting closes 15 seconds before the end. Songs of the previous round cannot
be selected in the immediately following round. On equal normal votes, the song voted
for first goes ahead; empty places are filled from the rotation order. If there is a
Golden Vote, first place is reserved for it and the remaining two places are filled by
normal selection.

## 3. Sign-in, wallet and balance

1. Register/sign in with a user. Try the session behavior when logging out and signing in again.
2. Connect MetaMask and link it to the account. Alternatively, try the wallet-signature
   sign-in flow. Switching to the wrong account should block payments.
3. Try the correct chain ID with the wrong local RPC: the deployment mismatch should be
   explained. After returning to the correct RPC, the balance should be read.
4. Claim JUKE from the local faucet; claiming again on the same day should show a
   waiting notice. Native test ETH is needed for gas. When the chain is reset, clear old
   nonce data for the test network only.
5. On a contract with an old but supported fee model, free broadcast, balance and admin
   reads should work; paid actions should be blocked with an explanation about the
   current deployment. Price constants must not be queried continuously during
   broadcast refreshes.

## 4. Song registration and individual listening

1. In Upload, check a public HTTPS audio URL; verify the duration, title and artist.
2. Reject the wallet confirmation: no registration fee and no successful registration
   should be created. Then confirm: the user −10, the platform +10 JUKE; the registration
   should appear in Library and Profile.
3. Let another user buy an individual listen of the same registration: listener −1,
   uploader +1 JUKE; audio should start, and if payment verification fails a clear error
   should appear.
4. For an uploader listening to their own song, the net JUKE change should be zero; gas
   is separate.
5. Try a very short/long, non-audio or private source; invalid metadata should be
   rejected before payment. Access to a public external audio source does not provide DRM.
6. Repeat the [Suno import](SUNO-IMPORT.md) and [Google Drive](DRIVE-AUDIO.md) scenarios.
   In addition to the Suno page/preview link, a real audio source that can play in the
   global broadcast is required; the registration fee is still only 10 JUKE.

## 5. Global round, votes and refunds

1. Use **Join the live broadcast** in two browser sessions. You should hear roughly the
   same moment of the same song. After a page reload, playback should return to the
   broadcast's current position.
2. In a clean target round, cast 10/7/5/3 votes for four eligible songs. The payments
   should go to escrow as 10/7/5/3 JUKE. The projected order, vote bars and activity
   should update; it should not be possible to vote for a song that is playing.
3. Once voting closes, late votes should be blocked. When the keeper settles the round,
   the first three songs should play; the proceeds should go to the uploaders and the
   last song's 3 JUKE back to the payer.
4. Try a normal-vote tie in a separate round; the song voted for first should win. When
   there are no votes, rotation should be used. Round results and Vote History should
   show the correct target.
5. Try rejecting a transaction in the wallet, and reloading the page after it has been
   broadcast. Checking the saved transaction hash must not send a second payment.

Golden Vote test: pay 10 JUKE for another eligible song; 1 should go to the uploader and
9 to the platform immediately. The golden song should play first in the next round and
its normal vote count must not increase. There is a single Golden Vote per target; the
same wallet can use it again after skipping one target round. Detailed balance and
negative tests: [P01/P02](PAYMENT-TESTS.md).

## 6. Resilience to broadcast interruptions

Do this in a separate test environment. Keep the chain, API and web client running and
pause only the keeper; confirm that chain time advances. Let several rounds pass.

- The player should continue with the same rotation; no immediate back-to-back repeat
  should occur.
- While settlement is behind, new voting should stay closed.
- Restart the keeper with the same configuration. The recorded rounds should match the
  broadcast schedule that was heard; pending payouts and refunds should complete.
- Catching up and settling again must not duplicate payouts/refunds. Restarting the chain
  does not test this scenario; it erases the whole demo state.

## 7. Personal features and local rooms

- Add/remove favorites in Library; create a vote draft from two favorites. A preview of
  2+3 votes should show 5 votes / 5 JUKE. A draft for an old target round must not be
  sent to the new round without explicit review.
- Create a playlist, change its order, reload and share it. The shared order should be
  kept; a visitor must not be able to change the owner's list.
- Profile/Your Musics should show only the linked wallet's uploads.
- In delegation, choose a limit/expiry; JUKE should come from the owner and gas from the
  delegate. Renewing the authorization must not reset the limit already spent in the
  same round; refunds should go to the owner.
- For local room creation, invitations, free listening, price/rules, members,
  pause/restart and closing, follow the [combined five-account test](COMBINED-FEATURE-TESTS.md)
  and the [local rules](LOCAL-JUKEBOX.md).

## 8. Transaction history and admin

1. In **Transactions And Income**, compare registration, listening, votes, refunds,
   Golden shares and the local room fee. An approval must not count as a payment;
   description events and transfers in the same transaction must not double the totals.
2. **Vote History** should show only the account's own relevant votes, with delegation
   and local session/round distinctions. Do not interpret totals that are limited to the
   loaded records as a lifetime balance.
3. In the local demo, open the panel with admin/admin. Platform Income should show the
   registration/Golden/room income. Local movements should appear with their own types
   and the room name; they must not be added to the global round vote/escrow statistics.
4. A normal account must not be able to access admin data. The admin must not link a
   wallet and must not be able to go to the listener/local pages. The bot switch should
   be able to pause and resume the automatic users.

## 9. Validation record

Run the backend, contract and frontend checks from the README. For each manual scenario,
record the commit, environment/deployment, accounts, round/session, hashes and the
expected and actual outcome. Record automated test results and manual MetaMask/audio
acceptance separately; do not mark a scenario that was not run as passed.
