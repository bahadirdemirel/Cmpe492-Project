# Five-account local demo guide

This guide uses the current `npm run demo` flow from the repository root. The
global broadcast consists of **three-whole-song rounds** instead of fixed
minute-long slots. Detailed fee acceptance tests are in [PAYMENT-TESTS.md](PAYMENT-TESTS.md).

## Starting

1. Complete the [README setup](../README.md#setup); the contract, API and web dependencies must be installed.
2. Run `npm.cmd run demo` in the repository root (`npm run demo` outside PowerShell).
3. Take the web/API/RPC addresses and the new contract addresses from the startup output.
   The defaults are web `http://localhost:5173`, API `http://localhost:8000/api`,
   RPC `http://127.0.0.1:8545` and chain ID `31337`. If `DEMO_WEB_URL`,
   `DEMO_API_URL` or `DEMO_RPC_URL` are set, use the values shown in the output.

The launcher opens a new local chain, deploys the current global/local contracts,
resets the `backend/demo.sqlite3` demo database, registers 10 sample songs and
starts the API, web, keeper and demo bots. The normal `backend/db.sqlite3` is not
changed. The generated WAV files are served by the local API; the sample audio
does not need an external hosting service.

## Accounts and MetaMask

| Application account | Password | Hardhat account index | Uploaded songs |
| --- | --- | --- | --- |
| demo1 | demo.user!1 | 1 | JukeBoxDemo1, JukeBoxDemo6 |
| demo2 | demo.user!1 | 2 | JukeBoxDemo2, JukeBoxDemo7 |
| demo3 | demo.user!1 | 3 | JukeBoxDemo3, JukeBoxDemo8 |
| demo4 | demo.user!1 | 4 | JukeBoxDemo4, JukeBoxDemo9 |
| demo5 | demo.user!1 | 5 | JukeBoxDemo5, JukeBoxDemo10 |
| admin | admin | No wallet linked | Admin panel |

1. Add the local demo network to MetaMask with the RPC and chain ID from the startup output.
2. Import the test wallet you need with its private key from Hardhat's startup
   output. Compare the account index with the address; the application account's
   password, the wallet address or a recovery phrase cannot be used instead of the
   private key. If the account is already added, select it instead of importing it again.
3. Sign in to the application as demoN, select the same account in MetaMask and connect.
   The Wallet JUKE field should show a number. If a wrong-RPC warning appears, fix
   the selected network's RPC address, not only the network name.
4. Tabs in a single Chrome profile share MetaMask's selected account. Working with
   the five accounts one after another is enough. To show different active wallets
   at the same time, use five separate browser profiles with the matching demo
   session in each.
5. If a restarted local chain causes an old nonce error, use MetaMask's
   **Clear activity tab data** option for this test network only.

Each demo wallet starts with 1000 JUKE and pays 20 JUKE in total for its two song
registrations. Before voting, its net starting balance is **980 JUKE**. The platform
treasury is Hardhat account 17, the membership signer is 18 and the keeper is 19.
The registration fees of the ten songs bring the platform **100 JUKE**; the initial
total supply is **5000 JUKE**. Extra faucet claims increase the supply; fees and
revenue distribution neither increase it nor burn it.

These are public Hardhat test accounts and local-only demo passwords. Do not hold
real assets in these wallets. Native test ETH is for gas and is separate from the
JUKE balance. The admin account does not use the listener pages and does not link
a wallet.

## Automatic opening scenario

| Song | Duration | Uploader |
| --- | --- | --- |
| Demo1 / Demo6 | 40 / 25 seconds | demo1 |
| Demo2 / Demo7 | 45 / 55 seconds | demo2 |
| Demo3 / Demo8 | 35 / 20 seconds | demo3 |
| Demo4 / Demo9 | 30 / 60 seconds | demo4 |
| Demo5 / Demo10 | 50 / 40 seconds | demo5 |

- Round 1 plays **Demo1 → Demo2 → Demo3**, 120 seconds in total.
- During this round one vote each arrives: demo1 → Demo7, demo3 → Demo9,
  demo5 → Demo7, demo2 → Demo8, demo4 → Demo10. Each vote costs **1 JUKE**.
- Round 2 plays **Demo7 → Demo9 → Demo8**. Demo7 leads with two votes; on equal
  votes, the song that was voted for first wins. Demo10 comes fourth and demo4 is
  refunded **1 JUKE**. The uploaders of the selected songs receive **2 / 1 / 1 JUKE**.
- If only these transactions take place, after settlement the demo1–demo5 balances
  are **979 / 981 / 980 / 981 / 979 JUKE** respectively. The platform stays at 100
  and the supply at 5000. If other round payments or faucet claims happened, do not
  use these fixed balances.
- From round three onward, the bots may vote, listen and buy a Golden Vote.

The keeper completes round transitions and payout/refund batches automatically. If
settlement is waiting, check the system status in the admin panel and the keeper output.

## Taking control for manual tests

1. Turn off the **Demo Users** switch in the admin panel, or run
   `npm.cmd run demo:bots:pause` in another terminal. Use `demo:bots:status` for the
   status and `demo:bots:resume` to restart them.
2. Pausing does not cancel the fixed second-round scenario from the first round.
   Wait for it to finish; do manual vote and Golden Vote tests in the third or a
   later clean round. Bot transactions that were already sent may still be confirmed.
3. Note the target round you will test, the starting balances and the eligible songs.
   The three songs that are playing cannot be selected again in the next round;
   voting closes 15 seconds before the end.
4. Use the [payment scenarios](PAYMENT-TESTS.md): registration 10, listen 1,
   normal vote 1, local room 100, Golden Vote 10 JUKE (1 uploader + 9 platform).
5. Use the [combined feature tests](COMBINED-FEATURE-TESTS.md) to try the favorites
   draft, playlist order, local members, transaction history and admin separation.

The launcher does not prepare favorite lists, personal playlists or a pre-opened
local room; create these through the user interface in the relevant scenario.

## Stopping and restarting

Press Ctrl+C in the terminal where you started the demo. Running `npm run demo`
again renews the chain and the demo data; old room codes, contract addresses and
transaction hashes are not valid in the new deployment. Use the new addresses and
clear MetaMask's local network activity data when needed. For general web checks
see [WEB-TESTING.md](WEB-TESTING.md); for local rules see [LOCAL-JUKEBOX.md](LOCAL-JUKEBOX.md).
