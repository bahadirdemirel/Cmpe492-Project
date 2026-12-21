# RadioJuke web client

React/Vite client for the RadioJuke Django API and the CommunityJukebox/LocalJukebox
contracts. The implementation baseline is [main `180b0a4`](https://github.com/bahadirdemirel/Cmpe492-Project/commit/180b0a4df36add7c86630008b1a6ee354a3e157b),
matching [Wiki Requirements 2.1](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements).
The current delivery focus is the web application; `mobile/` retains an earlier prototype.

## Features and payment rules

- Password or wallet-signature authentication, linked-wallet ownership checks and session logout.
- Public audio URL registration, Suno provenance with playable audio, and public Drive audio through the API relay.
- Free synchronized global playback: three whole songs per round, 15-second voting cutoff and no immediate previous-round repeats.
- Normal and delegated votes, atomic favorite-song vote drafts, uploader payouts and full excluded-vote refunds.
- Golden Vote: one per target global round, first-place priority, no normal votes added, no delegation and a one-round wallet cooldown.
- Favorites, ordered public/private playlists, shared playlist pages, personal uploads, Vote History and wallet activity.
- Invite-based local rooms with independent broadcasts, owner-defined playlists/rules and member management.
- A separate staff monitoring panel with global/local transaction labels, platform income and optional local-demo bot controls.

| Action | JUKE charge and recipient |
| --- | --- |
| Register direct audio or a Suno-associated song | 10 to platform treasury |
| Individual listen | 1 to the registered uploader |
| Normal global vote | 1 per vote; escrow until selected payout or full refund |
| Golden Vote | 10 immediately split into 1 to uploader and 9 to treasury |
| Create local room | 100 to treasury once |
| Local vote | Owner-selected whole-JUKE price, including 0; selected payout or full refund |

All application fees are transfers; no JUKE is burned. ERC-20 precision remains
18 decimals, and native gas is separate. The app checks the fee model before
spending/approving JUKE, caches that result per deployment and leaves free
listening, balance reads and monitoring available on supported older deployments.
External audio URLs remain public; paid playback is an application flow, not DRM.

## Run the complete local demo

Install the backend, contract and frontend dependencies using the
[root setup](../README.md#setup). Then, from the repository root:

```powershell
npm.cmd run demo
```

This starts the chain, deploys both contracts, prepares five demo accounts and ten
songs, and starts API, keeper, web and bots. Each start resets the separate demo
chain/database; the normal database is unchanged. Use the addresses printed by
the launcher. Default web/API/RPC ports are 5173/8000/8545, chain ID 31337.
See the [demo guide](../docs/DEMO-GUIDE.md) for credentials, wallet mapping, scripted
rounds and pausing bots before manual tests. The launcher already starts Vite.

## Run only the frontend

Use this path when the configured API, chain and contracts are already running.
The web dev server alone does not start them or the keeper.

From `frontend/`:

```powershell
npm.cmd ci
# First configuration only; keep an existing .env.local:
Copy-Item .env.example .env.local
npm.cmd run dev
```

Set the following public variables in `.env.local`:

| Variable | Meaning |
| --- | --- |
| `VITE_API_URL` | Reachable Django API base URL, including `/api` |
| `VITE_CHAIN_ID` | Expected EVM network; 31337 for the local demo |
| `VITE_CHAIN_NAME` | Display name used when adding the wallet network |
| `VITE_CHAIN_RPC_URL` | The exact RPC for this deployment |
| `VITE_JUKECOIN_ADDRESS` | Current CommunityJukebox registry/token address |

Match the backend's `CHAIN_ID`, `CHAIN_RPC_URL` and `JUKECOIN_ADDRESS`. The frontend
gets the local contract address/epoch from `GET /api/local/config/`; configure
`LOCAL_JUKEBOX_ADDRESS` on the backend. Set backend CORS and `WALLET_LOGIN_DOMAIN`
for the actual web origin. Restart Vite after changing environment values.
No private keys, admission-signing keys or Django secrets belong in `VITE_*`.

MetaMask must use the same RPC and linked wallet as the application account.
Chain ID alone cannot distinguish reset/parallel local chains. If a local-chain
restart leaves stale wallet nonces, clear activity data only for that test network.

## Main routes and source layout

| Route | Access / view |
| --- | --- |
| `/login`, `/register` | Signed-out authentication |
| `/dashboard` | Member dashboard; tabs select live, library, upload, playlists and personal views |
| `/local`, `/local/join/:invite`, `/local/rooms/:roomId` | Member local directory, invitation and room views |
| `/transactions` | Member wallet activity and income |
| `/playlist/:token` | Public shared playlist; staff redirect to their panel |
| `/admin-panel`, `/admin-panel/rounds/:roundId` | Staff monitoring and finished-round detail |

Member routes share `src/pages/JukeboxPage.jsx` and the dashboard player.
`src/components/` contains player, voting, local-room, playlist and history views.
`src/web3/` handles wallet calls, deployment checks and chain reads;
`src/music/` holds selection/history/draft logic; `src/api/` and `src/auth/`
handle HTTP requests and authentication. Backend and contracts enforce their own
permissions; hiding a UI control is not the authorization boundary.

## Checks and build

From `frontend/`:

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

Tests use the Node test runner for frontend logic and RPC/API fixtures. They do
not exercise React screens, MetaMask prompts or audible playback end to end.
The [wiki test report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report)
records the verified baseline; manual acceptance remains separate.

Build output is `dist/`. `npm.cmd run preview` serves it locally (normally port
4173); it still needs the API/RPC and matching CORS/wallet-login origin settings.
`VITE_*` values are embedded at build time, so configuration changes require a
new build. A deployed host must serve the SPA entry point for client routes;
production hosting/keeper operation is still an open deployment item.

For manual checks use [WEB-TESTING](../docs/WEB-TESTING.md),
[PAYMENT-TESTS](../docs/PAYMENT-TESTS.md) and
[COMBINED-FEATURE-TESTS](../docs/COMBINED-FEATURE-TESTS.md).
The [documentation index](../docs/README.md) separates current guides from
historical QA reports; the old `qa/web`/`qa/pr2` harnesses are not current acceptance runners.
