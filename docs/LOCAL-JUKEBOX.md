# Local jukebox setup and acceptance checks

Local rooms use the existing JUKE token and music registry. Any normal user can pay **100 JUKE once** to create a room; the fee goes directly from their wallet to the deployment's platform treasury. A room has no expiry and remains available until its owner closes it. Joining and live listening have no JUKE fee. Wallet transactions still require native gas. Fees do not burn JUKE.

## Running the demo

After the normal first-time dependency setup, run `npm.cmd run demo` from the repository root. The demo deploys both contracts and configures API/web/keeper addresses automatically. It uses accounts 1–5 for demo1–demo5, account 17 for the platform treasury, account 18 for admission signatures and account 19 for keeper gas. Password: `demo.user!1`.

The defaults remain web `http://localhost:5173`, API `http://localhost:8000/api`, RPC `http://127.0.0.1:8545`, chain ID `31337`. Optional `DEMO_WEB_URL`, `DEMO_API_URL` and `DEMO_RPC_URL` overrides must be loopback HTTP URLs; use the actual addresses printed by the launcher. See the [demo guide](DEMO-GUIDE.md).

The same browser origin's code/link is accepted by the join form. Use the matching RPC in MetaMask; two local chains can share chain ID and deployment addresses. After restarting a chain, clear its old MetaMask activity/nonce data. Each demo start resets its separate demo database and in-memory chain.

## Owner workflow

1. Sign in and link/connect that user's wallet from the shared account menu at the top right. Select the **Local jukebox** tab and press **+ Create local jukebox**. Global, local and transaction views use the same header and account menu.
2. Enter a room name and choose songs from the registered library or one of your own playlists. Use the arrows to set their rotation order.
3. Set 1–5 songs per round, a whole-JUKE vote price (0 for free, or a positive integer), cumulative vote cap 1–1000 per member per round, voting on/off and consecutive repeats on/off. Fractional prices are rejected in the form and contract. The default is three songs, 1 JUKE, cap 100 and repeats off. Prices fit the contract's uint128 token-unit field.
4. When repeats are disabled, select at least twice as many songs as the round size. Playlists hold at most 50 distinct songs. One-song rounds require every song to be longer than the 15-second voting cutoff.
5. Create the room. MetaMask may first request approval for the exact 100 JUKE and then the actual creation payment. Approval alone does not create a room or transfer the fee.
6. Save the displayed invitation code/link. Invitations are hashed in the directory; the plaintext is shown when generated. If you lose it, **Generate new invite** produces another. Existing members stay joined; the previous code stops working for new joins. Anyone possessing a current code can join and share it.
7. Press **Start room**. Every member hears the same room timeline independently of the global broadcast.
8. Use **Pause room** before changing the playlist or rules. Pending, unselected votes are cancelled and refunded under their original session's price. Saving changes or restarting a paused broadcast creates a new session version, without another creation fee. Old payment batches remain accessible.
9. **Close room permanently** stops new joins, voting and playback. Pending votes remain refundable. Already finalized selections keep their uploader payments. Closing has no creation-fee refund.

## Guest workflow

1. Open the invite link. If signed out, sign in/register and return to that link, then press **Join room**. Alternatively paste the code/link into the join form.
2. Press **Join the live broadcast** in the shared bottom player to listen without a wallet transaction. The browser still needs the normal user gesture to play audio.
3. To vote, link/connect your wallet and press **Enable voting for my wallet** once per room. This transaction has no JUKE charge. It uses a short-lived, wallet-bound admission permission issued only after joining with the code.
4. Buy votes only for songs in the owner's playlist. The member cap is cumulative across songs and transactions. With repeats off, songs selected in the preceding round cannot be voted for again immediately.
5. Paid votes may require a separate exact-amount JUKE approval. Votes stay in the contract only until settlement. Selected-track vote funds pay the original registered uploader; excluded votes return to the paying wallet. Free votes still require a wallet transaction and follow the cap.

## Playback, voting and settlement

Each room/session has its own rotation line, rounds, voter totals and escrow. While a round plays, votes choose the next. Voting closes 15 seconds before the last fixed round ends. Ties keep first paid/free candidate order. Voted songs play first and missing positions come from the owner's rotation line. With voting disabled, the whole queue rotates without paid voting.

The keeper can fix the next round during the 15-second interval, so the next voting round may open before the preceding audio round has fully ended. Use the displayed room/session/round numbers when checking results. Votes are bound to those numbers; a late transaction cannot silently pay into a different session.

Read-only playback continues through multiple missed rounds using the same rotation that later settlement records. Its cost depends on playlist size, which is bounded at 50, rather than elapsed outage time. Voting remains closed while the keeper is behind. The local keeper visits rooms round-robin, fixes at most eight missed rounds per transaction and processes bounded payment batches. Permissionless buttons can perform those steps too.

Each round accepts at most 24 different voted songs and 64 distinct paying wallets per song. These bounds match the bounded settlement model. No separate balance, deposit or financial transaction ledger exists on the server.

## Access and deployment

The API room directory lists only owned/joined rooms. Knowing a room UUID or on-chain numeric ID does not grant API membership or on-chain voting permission. Invite joins are throttled. Owner-only metadata edits and contract controls are checked independently.

This is application-level invite access: registered audio URLs, blockchain metadata and transactions remain public. It does not encrypt audio or prevent someone reading public blockchain data directly. There is no separate commercial account type.

For an existing deployment, deploy `contracts/ignition/modules/LocalJukebox.ts` with `registryAddress`, `treasuryAddress` and `admissionSignerAddress`, then set the backend's `LOCAL_JUKEBOX_ADDRESS`. The frontend obtains that address/epoch from `/api/local/config/`; it verifies both wallet and app RPC deployments before approving or spending JUKE.

The admission signer authorizes room membership only; it never holds user funds or sends transactions. Production requires a dedicated `LOCAL_ADMISSION_PRIVATE_KEY` matching the immutable signer address. Its established EIP-712 signatures bind the room, member wallet, expiry, nonce, contract epoch, chain and contract address. The local Hardhat demo signs through unlocked account 18 only when the RPC is loopback and chain ID is 31337. Never reuse public demo accounts in production.

Creation uses a persistent random request ID. If payment confirms but indexing fails, use **Recover creation** or **Check / continue saved action**; successful creation is discovered on-chain without paying again. Saved actions include their deployment epoch and verify the exact confirmed calldata, sender, contract and event. A stale record from a reset chain cannot confirm a different deployment's payment.

## Acceptance scenarios

- **Creation/recovery:** pay once, check treasury +100 JUKE, reload after confirmation and finish indexing without a second payment. Wallet rejection leaves a recoverable draft.
- **Invites:** another user cannot open the room by UUID; valid code joins. Rotate the code, verify old code fails for a new guest and existing guests remain.
- **Guest rights:** guests can listen and vote after enabling their wallet, but cannot rename, configure, pause or close the room.
- **Votes/refunds:** at 1 JUKE/vote, in a clean three-track round vote 10/7/5/3 for four eligible songs. The first three play and the fourth's 3 JUKE returns. If one non-uploader pays all four purchases, their net cost is 22 JUKE; with separate voters, compare each payer's spend/refund and any uploader income separately. Reprocessing does not pay twice; total supply stays unchanged.
- **Rules:** cap 5 blocks a sixth cumulative vote. Price 0 produces no JUKE transfer. Voting off follows the owner's saved rotation. Repeats off blocks the preceding selection; on allows it.
- **Pause/change/close:** pause with outstanding paid votes, save a different price/list, restart and verify old pending votes refund at their original price. Close permanently and verify new admission/votes fail while old refunds stay payable.
- **Independence/continuity:** local votes do not change another room or global votes. Compare a long-outage broadcast with the fully caught-up schedule at the same timestamp.

Run the existing backend, contracts and frontend test commands. The local tests add admission interoperability, access control, payment, cancellation and recovery coverage to those suites.

## Member controls and transaction history

The owner can list members, remove a member and explicitly allow rejoining. A linked wallet's removal/allowance must first confirm on-chain. Removed users cannot reuse the invitation; allowing rejoin requires a new invitation join and wallet activation. Guests can leave. Leaving/removal never erases purchased votes, payout recipients or the same-round cumulative cap. API access reconciles chain revocations even when the acknowledgement was interrupted. Migration `0008_local_membership_status` stores access status, not money.

The Transactions link reads the linked wallet's JUKE movements and approvals directly from chain logs, including room creation fees, votes, refunds and uploader income. See [combined Turkish test scenarios](COMBINED-FEATURE-TESTS.md) for all four additions and deployment prerequisites.
