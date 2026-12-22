# Cmpe492-Project

Boğaziçi University Computer Engineering graduation project: a community Web3 jukebox.

## Documentation

The implementation baseline is [main `180b0a4`](https://github.com/bahadirdemirel/Cmpe492-Project/commit/180b0a4df36add7c86630008b1a6ee354a3e157b), after PR #11. Start with the [documentation index](docs/README.md), [Wiki Requirements 2.1](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements), [design/UML pages](https://github.com/bahadirdemirel/Cmpe492-Project/wiki) and [test evidence](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report). The [frontend guide](frontend/README.md) covers web configuration, routes and checks. Historical QA reports are labelled separately from current setup and acceptance guides.

## Current web behavior

- Wallet signature login, or password login with a linked wallet.
- JUKE payments directly from the connected wallet; no platform deposit balance.
- Individual paid listens transfer 1 JUKE directly to the registered uploader.
- Register a public audio URL, title, artist, duration and uploader on-chain. Audio remains on its original host; the API saves no audio files.
- Public Google Drive audio links are supported through a bounded, stateless streaming relay, including seeking for global playback.
- Upload from Suno: resolve a song/share link, preview it, and register its source together with a playable audio URL for synchronized global playback.
- Personal favorites, shareable playlists and a Profile tab for your uploads and playlists.
- Buy any number of votes at 1 JUKE each. While one round plays, the next round is voted on.
- Every round plays exactly 3 songs, so its length is the sum of their lengths. Voting closes 15 s before the playing round ends.
- Without Golden Vote, the 3 most-voted songs play (ties: the song voted first wins); free places come from the rotation line. Golden Vote reserves first place, leaving two places for normal ranking/rotation. See [Rounds](#rounds).
- Normal votes on selected songs pay their uploaders; all excluded normal votes return in full to the voters' wallets.
- Permissionless on-chain finalization and bounded refund batches. A local development keeper automates them.
- Revocable voting delegation with an owner-defined per-round spending cap and an expiry; refunds go to the paying owner.
- Live voting view: countdown, the projected next round, vote bars with the top-3 line, and an activity feed.
- Golden Vote: once per round, the first wallet to pay 10 JUKE puts one song first in the next round. The uploader receives 1 JUKE immediately and the platform treasury receives 9 JUKE. It adds no votes, cannot be delegated, and the same wallet must skip a round before using it again. Golden songs get gold cards and a gold player bar.
- Vote History: each user sees only their own votes (global and local rooms), with the time, the result and whether the payment or refund was sent, including votes their delegate placed for them and votes they placed for someone else.
- Shared playlist visitors can sign in and listen or buy votes for the next round.
- Invite-only local jukebox rooms: one-time 100 JUKE creation paid to the platform, code/link joining, independent broadcasts and owner-defined playlists, whole-JUKE voting prices (0 means free), caps and replay rules. See [local setup and acceptance checks](docs/LOCAL-JUKEBOX.md).

Registration costs 10 JUKE paid directly to the configured platform treasury. No application fee burns JUKE: registration, listening, Golden Vote, room creation and vote settlement preserve total supply. Unselected/cancelled votes receive full refunds. Native gas is separate. ERC-20 precision remains 18 decimals; application fees and their shares are whole JUKE.
Global listening is free. Public URLs can also be accessed outside this application;
this is an interface-level paid listening flow, not DRM or private external hosting.

**Detailed Turkish setup, scenarios and acceptance checks:** [docs/WEB-TESTING.md](docs/WEB-TESTING.md).

**Whole-JUKE payment, revenue distribution and zero-burn acceptance checks:** [docs/PAYMENT-TESTS.md](docs/PAYMENT-TESTS.md).

**Suno import setup and acceptance checks:** [docs/SUNO-IMPORT.md](docs/SUNO-IMPORT.md).
Suno embeds provide a preview; global playback requires a public audio-file URL
for the same recording. A page link or browser blob is not a global audio source.
The new `registerSunoSong` method stores both URLs for one registration fee.
Apply backend migrations, including `0006_song_source_url`, and deploy the current
contract with its treasury parameter before using Suno registration. Older
contracts do not gain new methods; the current web client refuses all paid actions
on an older fee model while keeping supported free listening and reads available.

**Google Drive audio setup and checks:** [docs/DRIVE-AUDIO.md](docs/DRIVE-AUDIO.md).

## Demo: one command, fresh start

After the first-time [setup](#setup), run from the repository root:

```powershell
npm.cmd run demo
```

This starts a new local chain, deploys the contract, resets the demo database
(`backend/demo.sqlite3`; your normal `db.sqlite3` is not touched), registers 10
offline demo songs and starts the API, keeper and web app. Open
http://localhost:5173 and log in as `demo1` … `demo5`, password `demo.user!1`.

| Song | Length | Uploader and artist |
| --- | --- | --- |
| JukeBoxDemo1, 6 | 40 s, 25 s | demo1 |
| JukeBoxDemo2, 7 | 45 s, 55 s | demo2 |
| JukeBoxDemo3, 8 | 35 s, 20 s | demo3 |
| JukeBoxDemo4, 9 | 30 s, 60 s | demo4 |
| JukeBoxDemo5, 10 | 50 s, 40 s | demo5 |

What you see:

- **Round 1** plays JukeBoxDemo1, 2 and 3 (120 s).
- **Round 2 votes arrive live, about every 20 s:** demo1 → Demo7, demo3 → Demo9,
  demo5 → Demo7, demo2 → Demo8, demo4 → Demo10. Round 2 is Demo7, Demo9, Demo8.
  Demo10 ranks 4th, so demo4 gets the vote back.
- **From round 3 on,** demo1–demo5 act as bots. They vote at random moments in
  each voting window (sometimes skipping), have favourite songs, and sometimes
  listen. Pause or resume them with the **Demo users** switch in the
  [admin panel](#admin-panel), or from a second terminal:
  `npm.cmd run demo:bots:pause`, `npm.cmd run demo:bots:resume`,
  `npm.cmd run demo:bots:status`.

The demo songs are WAV files in `backend/demo_songs/`, served by the local API,
so the demo works offline. Your own uploads still use public https links.

**MetaMask:** add the network "Hardhat Local" (RPC `http://127.0.0.1:8545`,
chain ID 31337). Each start is a new chain, so after a restart use MetaMask →
Settings → Advanced → **Clear activity tab data**. Otherwise MetaMask keeps old
transaction counts and payments fail. On the local chain the wallet panel's
**Get Test 100 ETH** button adds 100 test ETH for fees each time it is clicked.
**Get 1000 JukeCoin** claims the contract's faucet (1000 JUKE, once a day);
the claim is a transaction, so the wallet needs a little test ETH first.

Logs are in `demo/.runtime/`. Stop everything with Ctrl+C.

> **Local only.** The demo users are unlocked Hardhat accounts whose keys are
> public. The demo scripts, the test-ETH endpoint and the local `http://` song
> links refuse to run anywhere but a loopback RPC on chain 31337. Never send real
> funds to these addresses, and never use them on a public network. No private
> keys are stored in this repository.

The current five-user walkthrough is [docs/DEMO-GUIDE.md](docs/DEMO-GUIDE.md).
The older `qa/demo/` and `qa/web/` harnesses target the previous fixed-length
time slots (`windowSeconds`); use `npm run demo` for the current 3-song rounds.

## Admin panel

When running `npm run demo`, log in on the normal login page as **`admin`**, password **`admin`**. Admin
accounts always open the admin panel at http://localhost:5173/admin-panel and
cannot use the radio: they cannot open the listener pages or link a wallet, so
they never vote, pay for listens or upload. Normal users never see the panel;
`/admin-panel` sends them back to the radio, and the API refuses its data to them.

The panel is read-only and updates every few seconds:

- **Key numbers:** songs (Suno and direct), users (demo users counted
  separately; admin accounts are not counted), JUKE given by the faucet, JUKE
  earned by the platform from registration/Golden/room fees, JUKE waiting in voting escrow, paid listens, votes, JUKE
  in circulation, playlists and favorites.
- **Live broadcast:** the song playing now, the voting countdown, and the
  current and next round.
- **Live transactions:** every JUKE movement on the contract with its type,
  from and to (username and address), amount, song, round and transaction hash.
  Filter by type, or pause the table while reading.
- **Local jukebox rooms:** a Local Rooms tile (rooms, room fees, room votes) and
  their own transaction types (Room fee to the platform treasury, Room vote,
  Room payout, Room refund) with the room's name. They are kept out of the
  global numbers, charts and round results.
  Names come only from the current network and contract epoch. If the local
  RPC is unavailable, global statistics remain readable and room IDs are used
  until names can be verified. Local payment history retries automatically
  after a connection failure, including payments from earlier blocks.
- **Charts:** votes and paid listens per round, top songs by votes and top
  uploaders by JUKE earned.
- **Past round results, rotation line and system health** (keeper and payment
  backlog). Each played song shows its votes. Click a finished round to open its
  detail page (`/admin-panel/rounds/<number>`): the played lineup, the vote
  ranking (with the tie rule), every vote and who placed it, each voter's spend
  and refund, and the paid listens while it played. A round that is still
  playing shows "Wait until the round is closed" instead.
- **Demo users switch:** pauses or resumes demo1–demo5 when the system was
  started with `npm.cmd run demo`. Otherwise the panel shows "System is started
  without demo option". All the statistics work in both cases.

The demo account is created only when debug mode, local chain ID 31337 and the
explicit demo flag configuration are all enabled. It is a staff viewer, without
superuser privileges, and is only created when missing. A changed password is
kept and existing users are never promoted. Normal deployments do not receive
default credentials: create an administrator with `python manage.py createsuperuser`
or provision a staff account with a private password. Any staff account opens the panel.

> **Security note:** `admin` / `admin` is meant for running the project on your
> own computer. If you deploy it on a server that other people can reach, change
> the password first, in Django admin (http://localhost:8000/admin/) or with
> `python manage.py changepassword admin`.

## Architecture

| Folder | Responsibility |
| --- | --- |
| `contracts/` | `CommunityJukebox` extends the faucet ERC20 token; owns the URL registry, payments, voting, selection, payouts and refunds |
| `frontend/` | React/Vite, MetaMask, direct contract calls, individual/global players, profile and playlist UI |
| `backend/` | Django authentication, favorites/playlists, read-only on-chain song index; no new web payment ledger |
| `demo/` | `npm run demo`: one-command local demo, scripted round 2, bots and their pause switch |
| `qa/web/` | Isolated API/chain/keeper/web setup and real-chain smoke test (previous slot model) |
| `mobile/` | Previous individual-play prototype; current web changes have not been ported |

The backend song table is an index keyed by chain ID, contract address, deployment
epoch and song ID. It can be rebuilt from the registry. It stores no audio for new
web uploads and is not authoritative for votes, wallet balances, payments or refunds.
Favorites, accounts and personal playlist metadata remain in Django.

## Setup

Requirements: Python 3.11+, Node.js 24, npm, MetaMask for wallet actions.

```powershell
cd backend
# First setup only:
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
# First setup only: copy .env.example to .env and set a real DJANGO_SECRET_KEY.
.\.venv\Scripts\python.exe manage.py migrate
cd ..\contracts
npm.cmd ci
npm.cmd run compile
cd ..\frontend
npm.cmd ci
```

Start each service in a separate PowerShell terminal from the repo:

```powershell
# 1. Chain
cd contracts
npm.cmd run node

# 2. Deploy, once per fresh node. This deploys CommunityJukebox, not the old token.
cd contracts
npm.cmd run deploy:jukecoin:local -- --parameters ignition/parameters.local.example.json

# 3. API
cd backend
.\.venv\Scripts\python.exe manage.py runserver

# 4. Development keeper; use the address printed by deployment.
cd contracts
$env:JUKECOIN_ADDRESS = '<deployed-address>'
npm.cmd run keeper:local

# 5. Web
cd frontend
npm.cmd run dev
```

Set `JUKECOIN_ADDRESS` and `CHAIN_RPC_URL` in `backend/.env`; match them with
`VITE_JUKECOIN_ADDRESS` and `VITE_CHAIN_RPC_URL` in `frontend/.env.local`.

The parameter example uses public Hardhat account 17 as the platform treasury for local testing. For another deployment supply the intended treasury address explicitly. The treasury is immutable; both the new constructor and event ABI require a fresh deployment. Existing contracts retain their previous rules. The web rejects the old payment model before sending payments. `npm run demo` configures the treasury automatically.

If the development machine cannot load Hardhat's native module, the demo launcher can use a separate compatible runner via `DEMO_HARDHAT_RUNNER` (JSON with `command` and string-array `args`). `DEMO_CONTRACT_ARTIFACTS` optionally supplies that runner's compiled artifacts. These are development-only settings; the normal launcher uses its installed Node/Hardhat directly.
Default API/web/RPC ports: 8000/5173/8545, chain ID 31337. Restart services after
changing their environment files. There is no `run_jukebox` Django worker anymore.

The local keeper uses unlocked Hardhat account 19 for gas and mines development
blocks. It rejects non-loopback RPC endpoints and chains other than 31337.
Deployment to a public network requires an appropriately funded keeper or another
participant to call `finalizeRound`/`processPayouts`; contracts do not execute
themselves just because a deadline passes.

## Rounds

- **3 songs per round.** A round is as long as its three songs together. Songs
  must be 15 s to 5 min long. The contract enforces this, and the upload form
  checks it before you pay.
- **Start.** Once 6 songs are registered, `startBroadcast` (anyone, once; the
  local keeper does it) makes round 1 from the front of the rotation line.
- **Voting.** While round N plays, everyone votes for round N+1. Voting closes
  15 s before round N ends.
- **Selection.** A Golden Vote song takes first place if one was purchased.
  Fill the remaining places with the highest normal-vote totals, skipping that
  song if it also received normal votes (ties: the song voted first wins).
  Without Golden Vote, all 3 places use normal ranking. Any unfilled places come
  from the front of the rotation line, shown as "up next if nobody votes".
- **No back-to-back repeats.** Songs of the round right before cannot be voted
  for or chosen.
- **Rotation line.** It starts in registration order. Every song that plays,
  voted or not, moves to the end, and new uploads join the end. Songs that were
  up next but were voted out keep their place.
- **Money.** Normal votes on selected songs pay their uploaders; all excluded
  normal votes are refunded in full. With Golden Vote, a song ranked third by
  normal votes can be excluded because one place is reserved. Golden Vote's
  uploader/platform shares are paid at purchase, separately from normal settlement.
- **No button needed to keep music going.** After the cutoff the contract
  already knows the next round, and the player reads it from there. If the
  keeper misses multiple rounds, playback continues through the same three-song
  rotation that later finalization records, without back-to-back repeats.
  Read-only playback skips elapsed library cycles without replaying every missed
  round. `advance`/`finalizeRound` still record results and unlock payouts and
  refunds; voting reopens as they catch up. Anyone can call them; the local
  keeper does it every second.

**This contract requires a new deployment.** The constructor takes the platform
treasury address; use the deployment parameter file described in [Setup](#setup).
Update API/web/keeper addresses together. Old token balances, registrations,
delegations and round history remain on the old contract; they are not migrated.

Delegation authorizes only `voteFor`, not ERC20 transfers or general wallet access.
The owner chooses 1–1000 votes per round and an expiry covering 1–144 rounds.
The delegate pays native gas; JUKE is charged directly to the owner's wallet.
Revoking, renewing or changing a delegate does not reset the round's spent cap.
Direct votes remain independent of this delegated cap. The staff panel counts
delegated votes once in song totals, sorts by votes, then paid listens and then
ascending song ID. Uploaders rank by JUKE earned. Registration timestamps remain
available on-chain but are not a ranking tie-breaker in this UI. Members have
personal Vote History instead of the previous Round History And Charts view.
Broadcast selection uses Golden priority, normal vote totals and first-vote order,
then rotation. See the [scope summary](docs/REQUIREMENTS-STATUS.md) for the boundary
between the original project brief and current implementation.

## Checks

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py test
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run
cd ..\contracts
npm.cmd test
cd ..\frontend
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

The [main CI run](https://github.com/bahadirdemirel/Cmpe492-Project/actions/runs/50885377777)
verified 94 backend, 65 contract and 65 frontend tests, frontend lint/build and
migration consistency on `180b0a4`. These are automated results, not coverage
percentages or complete browser/MetaMask acceptance. The [wiki test report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report)
records pending manual and operational checks. Documentation edits do not rerun
those application suites.

For current integration/manual acceptance, run the [five-user demo](docs/DEMO-GUIDE.md)
and follow [payment](docs/PAYMENT-TESTS.md) and [web](docs/WEB-TESTING.md) scenarios.
The older `qa/demo/`, `qa/web/` and `qa/pr2/` harnesses have not been updated for
the current contracts and are not current acceptance runners. Their reports are
[historical evidence](docs/README.md#historical-records); old prices, burn behavior
and fixed-duration slots in them apply only to their recorded baselines.

## Legacy compatibility

The previous `/api/tracks/`, `/api/plays/` endpoints, local-folder importer and
`CommunityJukebox.payForPlay` compatibility entry point remain for the mobile prototype. It shares the registry's direct-uploader 1 JUKE payment and replay protection with `listen`; `SongPlayed` remains the backend's receipt event. Clients use the reservation's registry song ID instead of the database ID. Unregistered recordings and old-deployment entries cannot reserve a new payment; they must be registered/indexed on the current registry first. Standalone `JukeCoin` is the faucet/token base, not a song registry. The current web UI
uses `CommunityJukebox.listen` and paid on-chain votes instead. The legacy stream
URL replay limitation is unchanged. `Jukebox.sol` is an unused toolchain starter.
