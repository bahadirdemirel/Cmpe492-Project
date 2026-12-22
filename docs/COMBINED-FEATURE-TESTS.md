# Combined test: vote draft, playlist order, local members and transactions

This guide tests the current web interface with five accounts together. Use
[PAYMENT-TESTS.md](PAYMENT-TESTS.md) for fee distribution and balance calculations,
and [LOCAL-JUKEBOX.md](LOCAL-JUKEBOX.md) for detailed local rules.

## Preparation

- Start the current demo according to the [Demo guide](DEMO-GUIDE.md). The accounts are
  demo1–demo5 with the shared password `demo.user!1`; use the startup output for the
  addresses and RPC.
- Pause the automatic bots and wait for the fixed second-round scenario to finish.
  Choose a clean target round for manual testing and record the starting balances.
- As demo1, create an **Acceptance playlist** and add the 10 demo songs. Personal
  playlists, favorites or a local room are not assumed to exist at the start. As demo2,
  add at least four songs to favorites in Library; you can swap out a song that becomes
  ineligible when the round changes.
- The application user and the selected MetaMask account must match. A single Chrome
  profile shares the active wallet across tabs; switch accounts one after another, or
  use separate browser profiles to show them truly at the same time.
- All listener screens use the shared top menu. The **Local jukebox** tab,
  **+ Create local jukebox**, **Votes per click** and **Join the live broadcast** in the
  shared bottom player are the entry points for the related actions.

## 1. Batch voting from favorites

1. Sign in as demo2 and connect the matching wallet. Open **Library → Favorites →
   Favorite vote draft**. Enter 2 and 3 votes for two eligible favorites that are not in
   the playing round. The preview should show **5 votes / 5 JUKE**.
2. Reload the page: the draft and the target round should be kept. If the round has
   changed, no payment should be sent to the new round without explicitly reviewing it
   with **Review for current round**.
3. Confirm **Buy all draft votes**: in one transaction, a total of 5 votes for two songs
   and a total charge of **5 JUKE**. A successful draft should be cleared; gas is separate.
4. In **Transactions And Income**, the vote rows of the same hash should total 5 JUKE;
   the batch transaction's description must not be counted as a second payment.
5. Try a playing song, 0 votes or 1001 votes: submission should be blocked. Rejecting in
   the wallet must not charge JUKE and must not delete the draft. For a hash that was
   already broadcast, use **Check transaction** instead of paying a second time.

Use a separate clean round for delegation: demo2 gives demo3 the right to cast 5 votes
per round. demo3 selects demo2 as the represented wallet. A total of 3+3 should be
blocked and 3+2 accepted; the JUKE comes from demo2 and the gas from demo3. Renewing the
authorization must not reset the spent limit; refunds for unselected votes go to demo2.

## 2. Playlist order and transfer to a local room

1. As demo1, open **Playlists → Acceptance playlist → View tracks**. The up button of the
   first song and the down button of the last song should be disabled. Move a song two
   places; after a reload, the order should be kept.
2. View it from another session with **Share**: the order should be the same and the
   visitor must not be able to edit it.
3. Let demo1 create an **Acceptance Room** with **+ Create local jukebox**. Choose your
   own playlist; the 10 songs should arrive in the order you saved. Use three songs per
   round, 1 JUKE per vote, a limit of 100 and repeats off. If an approval is needed,
   confirm the permission first and then the creation transaction: demo1 −100, platform
   +100 JUKE.
4. Save the invitation code/link and start the room. In a round without votes, the
   default rotation should follow the owner's order. Use **Pause room** first to edit.
   Pausing and restarting must not charge a second creation fee.

## 3. Five-person local voting and refunds

1. Let demo2–demo5 join with the code/link and confirm **Enable voting for my wallet**.
   The membership permission does not charge JUKE. demo1 should see five people,
   including themselves, with **Room members → Refresh members**.
2. For the same target session/round, choose four eligible songs that did not play in
   the previous round: A, B, C and D. Complete all payments before voting closes.
3. Let demo2 cast 10 votes for A, demo3 7 for B, demo4 5 for C and demo5 3 for D.
   The charges should be **10 / 7 / 5 / 3 JUKE**. If an approval is needed, the
   permission transaction must not count as a fee; the actual vote is confirmed separately.
4. Read the session/round you recorded in **Room results**: A/B/C should be selected.
   Once settlement completes, their uploaders should receive **10 / 7 / 5 JUKE**, and
   demo5 a **full refund of 3 JUKE** for D. The room owner does not receive other
   uploaders' income; normal votes give no share to the platform.
5. Check demo5's **Transactions And Income → Refunds** filter and the **Vote History**
   result. Reading or settling again must not duplicate the refund.

## 4. Member removal, re-admission and leaving

1. In a new target round, let demo2 vote; before it is settled, let demo1 remove demo2
   from **Room members**. The confirmation should come from the room owner's wallet.
2. On the next refresh, demo2 should lose room access and audio; they must not be able to
   enter again with the old invitation. Votes already cast and refund rights must not be
   deleted.
3. Let demo1 use **Allow rejoin**. demo2 joins with the current invitation and enables
   voting rights again. Earlier votes in the same round should still count toward the
   total limit.
4. Let demo2 leave with **Leave room**. If on-chain voting rights are enabled, they confirm
   the leave transaction. The room should disappear from their list; they should be able
   to join again with the current invitation.
5. While votes are pending, let demo1 use **Pause room**: unsettled votes should be
   refunded at the old price, also to members who left or were removed. Selected votes
   from an already finalized round are paid to the uploader. Try a price change in a
   separate session.

## 5. Transaction and income history

1. Open **Transactions And Income** and the local transaction link. Reading the history
   must not ask for a wallet signature; the movements of the wallet linked to the account
   should appear.
2. Filter the vote/income/refund rows together with registration 10, individual listen 1
   and local creation 100 JUKE. The hash/block should be correct, and the payment amount
   of an approval should be zero.
3. With **Load older activity** and **Refresh activity**, records must not be duplicated.
   The totals cover only the loaded/filtered records; gas is counted once per hash.
4. Buy an individual listen of someone else's song: listener −1, registered uploader
   +1 JUKE. For your own song, the net JUKE change is zero, with a native gas cost.
5. For Golden Vote, follow [P01/P02 in the payment guide](PAYMENT-TESTS.md) in a separate
   clean round: the 1/9 split of the 10 JUKE and its separation from the normal vote
   history should be visible.

## 6. Admin panel and local access separation

1. In the local demo, sign in with admin/admin. User/playlist counts, the global
   broadcast, votes, refunds and round details should be visible. **Platform Income**
   should include the registration, Golden and room fees; the supply must not decrease
   because of these fees.
2. Local payments should appear with the **Room fee / Room vote / Room payout / Room
   refund** types and the room name. Local round vote/escrow totals must not be included
   in the global statistics; ordinary JUKE transfers should keep their own transfer type.
3. When the admin opens `/local`, a local room or `/transactions`, they should be returned
   to the admin panel and must not be able to link a wallet. A normal user must not be
   able to access `/admin-panel` data.
4. The shared menu/wallet view should be kept across the global, local and transaction pages.
5. Turning **Demo Users** off/on should pause and resume the bots. Keep in mind that
   transactions already sent to the chain may still complete.

## Result record

Run the [README checks](../README.md#checks). Add the commit, chain/contract/epoch,
accounts, session/round, balances and hashes to the manual results. The new fee model
requires the current global/local contracts to be deployed together; the demo does this
automatically. The transaction history reads chain events and does not create a separate
user finance ledger on the server.
