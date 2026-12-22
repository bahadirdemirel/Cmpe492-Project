# JUKE payment and revenue distribution acceptance guide

This guide is for checking that payments made from wallets reach the correct
recipient, that refunds are complete and that application fees do not burn JUKE.
Use the [README](../README.md) for setup and the [Demo guide](DEMO-GUIDE.md) for the
five-account local environment.

## Fees and recipients

| Action | Paying wallet | Recipient |
| --- | --- | --- |
| Song registration | 10 JUKE | Platform treasury wallet |
| Individual listen | 1 JUKE | The song's uploader as registered on-chain |
| Normal global vote | 1 JUKE per vote | Escrow first; the uploader if selected, otherwise a full refund to the payer |
| Opening a local room | 100 JUKE, once | Platform treasury wallet |
| Local vote | Whole-number JUKE set by the owner; 0 = free | Escrow first; the uploader if selected, otherwise a full refund to the payer |
| Golden Vote | 10 JUKE | Immediately 1 JUKE to the uploader and 9 JUKE to the platform |

Listening to the global and local live broadcasts is free. ERC-20 precision remains
18 decimal places; application fees and shares are whole JUKE. Native gas is counted
separately from JUKE. An approval is only a spending permission, not a fee.

## Prerequisites and measurement

1. Deploy the current contracts, specifying a platform wallet. The fees of old
   deployments do not change; the new model requires a new deployment. The API and
   web client must use the same chain, global/local addresses and deployment epoch.
2. Take the valid web/API/RPC addresses from the demo's startup output. Select this
   RPC in MetaMask; a matching chain ID alone is not enough.
3. Choose two separate users/wallets: **A, the payer**, and **B, the uploader**.
   **T** is the platform treasury wallet. In the local demo, demo1–demo5 can be used;
   confirm from the startup output which account is linked to which wallet.
4. Pause the bots for manual trials. Also wait for the automatic second-round
   scenario to finish, and choose a clean target round. The Golden Vote must be free
   for that round. Three songs play in a global round; voting closes 15 seconds before
   the round ends.
5. Before each scenario, record the A/B/T balances, the global and local escrow
   balances, `totalSupply`, the round (and the session, for local) and the selected
   songs. Do not run the faucet or unrelated transfers during the scenario.
6. Compare transaction hashes, recipient addresses and outcomes with
   **Transactions And Income**, **Vote History**, the admin panel and, if needed, RPC
   records. Separate balance differences from other concurrent transactions; reading
   only the total on the screen is not enough.

## P01 — Golden Vote distribution and priority

1. As A, choose an eligible song owned by B that is not playing in the current round.
2. Buy a Golden Vote and confirm the 10 JUKE transaction in the wallet.
3. Once the transaction is confirmed, A should be **−10**, B **+1** and T **+9 JUKE**.
   The global escrow and `totalSupply` must not change. The transaction history must
   not count the same transfers as a fee a second time; the admin platform income
   should increase by 9.
4. The song should appear in gold and take first place in the next round. Its normal
   vote count must not increase because of the Golden Vote. A second Golden Vote for
   the same target round must not be possible.
5. When the round starts, confirm that the selected song plays first. If this song
   also received normal votes, only the proceeds of those normal votes are paid at
   settlement; the Golden Vote's 1/9 shares are not distributed again.

Extra trial: if A chooses their own song, the net wallet change is **−9 JUKE** and T
is **+9**. Do this trial separately, in a suitable round.

## P02 — Golden Vote cooldown and cancellation

1. After A's Golden Vote for target N is confirmed, try again with A for target N+1.
   The transaction should be blocked and no JUKE charged.
2. Another eligible wallet should be able to use N+1; A becomes eligible again for N+2.
3. In a separate suitable round, reject the wallet confirmation. The Golden slot must
   not be taken, the balance must not change and no successful payment record should
   appear. If a hash was already sent to the chain, check the existing transaction
   instead of paying a second time.

## P03 — Registration and individual listening

1. Open Upload as B. Check a public audio URL of 15–300 seconds; fill in the title and
   artist. If Suno is used, also provide a real audio URL that can play in the global
   broadcast. For Drive, see the [audio guide](DRIVE-AUDIO.md).
2. Confirm the registration. B should be **−10** and T **+10 JUKE**; the song should
   appear in Library and Profile. The `SongRegistrationPaid` event should describe the
   same fee.
3. Let A buy an individual listen of this song. A should be **−1** and B **+1 JUKE**;
   T and the total supply must not change. Audio should start once verification completes.
4. Let B listen to their own song: the net JUKE change is zero; native gas still applies.
5. Try rejecting the registration/listen confirmation. No payment and no success
   record should be created.

## P04 — Normal votes, payouts and refunds with five wallets

1. Choose four different songs eligible to play in the same target round: S1, S2, S3,
   S4. Do not use a Golden Vote in this round. Let demo1–demo4 cast **10, 7, 5 and 3
   votes** respectively; demo5 watches the results. The costs should be **10, 7, 5 and
   3 JUKE** respectively.
2. While the votes enter escrow, no income should be recorded for the uploader or the
   platform.
3. Once the round is settled and the keeper finishes the payout/refund work, S1/S2/S3
   should play. Their uploaders should receive **10, 7 and 5 JUKE** respectively;
   demo4 should receive a **full refund of 3 JUKE** for S4. The platform takes no share
   of these normal votes.
4. If a payer is also the uploader of a song, add the incoming proceeds to the balance
   calculation separately. In a delegation trial, the JUKE and refunds belong to the
   delegating wallet, and the gas to the delegate who sends the transaction.
5. Running settlement again must not repeat payouts or refunds. The round's escrow
   obligations should be closed. When the transfers between all wallets and the escrow
   are added up, JUKE should be conserved; `totalSupply` should stay the same as at the start.

## P05 — Local room fee and whole-number vote price

1. Let A create a new room. If an approval is needed, confirm it first, then the room
   transaction. Creation should leave A at **−100** and T at **+100 JUKE**; the supply
   must not change.
2. Pause the room and start it again: no new creation fee should be charged.
3. Set the vote price to **2 JUKE**, the round to three songs and repeats off. Add at
   least 10 different songs; repeat the 10/7/5/3 vote scenario with four eligible
   candidates. The charges should be **20/14/10/6 JUKE**, and the refund for the
   unselected candidate **6 JUKE**.
4. Pause the room while votes are pending: refunds for unsettled votes should be made
   at the price they were paid at. Set the price to **5 JUKE** for the next session and
   start it; new votes should use the new price.
5. Try a price of **1.5 JUKE**: the form and the contract should reject it. At a price of
   **0 JUKE**, vote counts/limits should work and JUKE balances must not change; the
   transaction may still cost native gas.

For membership, playlist order and access tests, use the
[combined feature scenarios](COMBINED-FEATURE-TESTS.md).

## P06 — Only payments blocked on an old deployment

Do this check in a separate development environment, with a deployment of an earlier
fee model that the same API/interface supports. Do not mix the new demo with old addresses.

1. Open the free global broadcast, balance reads and the admin panel: an old fee model
   alone must not disable them.
2. Try a paid registration/listen/vote: without sending a payment to the wallet, the
   application should explain that the current contracts need to be deployed.
3. In the RPC records, the price constants must not be read on every broadcast refresh.
   The result of the first pre-payment check should be reused for the same
   RPC/contract/epoch. After a temporary RPC error, the next attempt should be able to
   check again.
4. Switch to the current deployment and refresh the configuration: the new deployment
   should be checked again and a valid payment should be possible. Protection against
   the wrong chain/RPC/epoch remains in place.

## Automated checks and result records

After installing the dependencies, in the relevant folders:

- `contracts/`: `npm test`
- `backend/`: in the virtual environment, `python manage.py test` and
  `python manage.py makemigrations --check --dry-run`
- `frontend/`: `npm run lint`, `npm test`, `npm run build`
- If the mobile flow is being tried, the [mobile checks](../mobile/README.md#checks).

For each manual check, record the commit, chain ID, contract/epoch, account roles,
target round/session, before/after balances, transaction hashes and the expected and
actual outcome. Passing automated tests do not replace manual acceptance of MetaMask
confirmations and real audio playback.
