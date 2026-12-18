# Cmpe492-Project

Boğaziçi University Computer Engineering graduation project: a community Web3 jukebox.

## Current web behavior

- Wallet signature login, or password login with a linked wallet.
- JUKE payments directly from the connected wallet; no platform deposit balance.
- Individual paid listens transfer 0.001 JUKE directly to the registered uploader.
- Register a public audio URL, title, artist, duration and uploader on-chain. Audio remains on its original host; the API saves no audio files.
- Public Google Drive audio links are supported through a bounded, stateless streaming relay, including seeking for global playback.
- Upload from Suno: resolve a song/share link, preview it, and register its source together with a playable audio URL for synchronized global playback.
- Personal favorites, shareable playlists and a Profile tab for your uploads and playlists.
- Buy any number of votes at 0.001 JUKE each. While one slot plays, the next slot is voted on.
- Fixed 10-minute slots by default. Descending vote order, whole tracks only, total duration within the slot.
- Votes for selected tracks pay their uploaders. Votes for excluded tracks return in full to the voters' wallets.
- Permissionless on-chain finalization and bounded refund batches. A local development keeper automates them.
- Revocable voting delegation with an owner-defined per-round spending cap and an expiry; refunds go to the paying owner.
- Songs can receive direct and delegated votes and play in consecutive broadcast slots.
- Historical round results plus song/uploader charts using votes, paid-listen engagement and registration recency.
- Shared playlist visitors can sign in and listen or buy votes for the global next slot.

Registration currently costs 0.01 JUKE, burned directly from the registering wallet.
Global listening is free. Public URLs can also be accessed outside this application;
this is an interface-level paid listening flow, not DRM or private external hosting.

**Detailed Turkish setup, scenarios and acceptance checks:** [docs/WEB-TESTING.md](docs/WEB-TESTING.md).

**Suno import setup and acceptance checks:** [docs/SUNO-IMPORT.md](docs/SUNO-IMPORT.md).
Suno embeds provide a preview; global playback requires a public audio-file URL
for the same recording. A page link or browser blob is not a global audio source.
The new `registerSunoSong` method stores both URLs for one registration fee.
Run migration `0006_song_source_url` and deploy the updated contract before using
Suno registration. Previous deployments retain direct-audio registration.

**Google Drive audio setup and checks:** [docs/DRIVE-AUDIO.md](docs/DRIVE-AUDIO.md).

**Five-user demo with prepared accounts, wallets, URL songs, playlists and a live
balance board:** [docs/DEMO-GUIDE.md](docs/DEMO-GUIDE.md).
From the repository root, run `./qa/demo/start-demo.ps1 -KeepAlive` in PowerShell.
Accounts and test keys are generated under ignored `qa/web/runtime/`; they are
not committed or served by the balance board. The demo uses separate local ports
and a separate database, leaving normal development services untouched.

## Architecture

| Folder | Responsibility |
| --- | --- |
| `contracts/` | `CommunityJukebox` extends the faucet ERC20 token; owns the URL registry, payments, voting, selection, payouts and refunds |
| `frontend/` | React/Vite, MetaMask, direct contract calls, individual/global players, profile and playlist UI |
| `backend/` | Django authentication, favorites/playlists, read-only on-chain song index; no new web payment ledger |
| `qa/web/` | Isolated API/chain/keeper/web setup and real-chain smoke test |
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
npm.cmd run deploy:jukecoin:local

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
Default API/web/RPC ports: 8000/5173/8545, chain ID 31337. Restart services after
changing their environment files. There is no `run_jukebox` Django worker anymore.

The local keeper uses unlocked Hardhat account 19 for gas and mines development
blocks. It rejects non-loopback RPC endpoints and chains other than 31337.
Deployment to a public network requires an appropriately funded keeper or another
participant to call `finalizeRound`/`processPayouts`; contracts do not execute
themselves just because a deadline passes.

## Interval configuration

`JukeCoinModule` takes the `windowSeconds` deployment parameter, default 600.
Use 3600 for one-hour slots. This is immutable per deployment. See the manual
guide for the parameter file and deployment command.

Songs remain eligible in every voting round, including the round immediately
after they are selected. Each round has independent votes and payments. A song
can play in consecutive slots if it wins votes and fits each slot's time budget.
Unused broadcast time rotates through the entire library.

**The updated contract requires a new deployment.** The constructor now takes
only `windowSeconds`; the Ignition module defaults to 600 seconds.
Update API/web/keeper addresses together. Old token balances, registrations,
delegations and round history remain on the old contract; they are not migrated.

Delegation authorizes only `voteFor`, not ERC20 transfers or general wallet access.
The owner chooses 1–1000 votes per round and an expiry covering 1–144 rounds.
The delegate pays native gas; JUKE is charged directly to the owner's wallet.
Revoking, renewing or changing a delegate does not reset the round's spent cap.
Direct votes remain independent of this delegated cap. Charts count delegated
votes once inside total votes, then break ties by paid listens and newer
registrations. Broadcast selection still sorts only by total votes.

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

Isolated live-chain checks, in two terminals from repo root:

```powershell
.\qa\web\start-isolated.ps1 -KeepAlive
# Other terminal:
node qa/web/smoke.mjs
```

The isolated test uses ports 18000/18545/15173 and separate DB/log paths under
ignored `qa/web/runtime/`. It deploys a 30-second demo interval and reads public
Samplelib WAV recordings in the test client to obtain actual durations; the API
does not download their audio. See [the validation report](qa/web/TEST-REPORT.md).

## Legacy compatibility

The previous `/api/tracks/`, `/api/plays/` endpoints, local-folder importer and
`JukeCoin.payForPlay` event remain for the mobile prototype. The current web UI
uses `CommunityJukebox.listen` and paid on-chain votes instead. The legacy stream
URL replay limitation is unchanged. `Jukebox.sol` is an unused toolchain starter.
