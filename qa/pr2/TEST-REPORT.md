# PR #2 feature test report

Tested on 21 October 2026 against [PR #2](https://github.com/bahadirdemirel/Cmpe492-Project/pull/2), commit `3c66510a3eca9b2bdaf13f6bee4aa91259691a51`.

## Executed checks

| Check | Result | Coverage |
| --- | --- | --- |
| Django suite | 20 passed | Registration, password validation, duplicate usernames, login, profile, logout, wallet address normalization, authenticated track list, protected media, music import/pruning, payment validation, play ownership, duplicate transactions, stream signatures/expiry, unavailable RPC and missing configuration |
| Hardhat suite | 10 passed | Token metadata/supply, faucet, per-wallet cooldown and reclaim after 24 hours, ERC-20 transfers, exact payment burn/event, insufficient balance, backend event signature; starter Jukebox payment and withdrawal authorization |
| Live API + actual local blockchain | 27 passed, 1 failed | Health, authentication, CORS, music listing, reservation, invalid transactions, faucet, balance checks, real token burn, real receipt verification, audio response, replay, duplicate confirmation, transaction reuse and logout |
| Frontend lint | Passed | `oxlint` |
| Frontend production build | Passed with warning | Largest JavaScript chunk is 536.66 kB; Vite warns above 500 kB |
| Browser interaction, MetaMask popups and audible playback | Pending manual verification | No browser was connected to the automation tools |

These counts overlap in feature coverage; they are not 58 independent product features. The live test uses a real RPC receipt, whereas Django's payment unit tests use mocked receipts. Receiving audio bytes does not verify that a browser can decode and play the recording.

The pre-existing local modification to `frontend/package-lock.json` was preserved. No application source files were changed. The build used the currently installed frontend dependencies, not a fresh install of the committed lockfile.

## Confirmed failure: paid stream can be replayed

**Expected:** The README describes one payment buying one listen, with a one-use player.

**Observed:** After one successful payment, requesting the signed `stream_url` twice returned HTTP 200 and the identical complete audio both times. No additional JUKE was burned. A valid URL is also a bearer credential, so it can be used in another client during its validity window.

**Location:** `backend/music/views.py`, `stream_play` (lines 84–102). The handler checks the signature, age and payment, then opens the audio on every request. It never records that the streaming permission has been used. The frontend hides replay controls but does not enforce this server-side requirement.

**Reproduction:** Run `node qa/pr2/smoke.mjs`; the check named `A paid stream URL cannot be replayed (one-payment-one-listen requirement)` fails. Detailed results, test wallet and payment transaction are in `results.json`. The script deliberately exits with code 1 when this requirement fails.

If the intended policy is instead unlimited streaming during a 10-minute paid window, the README and UI should describe that policy. If a single playback session is required, the server needs a session-consumption design that also accounts for browser media requests and retries.

## Rerun automated checks

Run from the repository root in PowerShell:

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py test --verbosity 2
cd ..\contracts
npm.cmd test
cd ..\frontend
npm.cmd run lint
npm.cmd run build
cd ..
node qa/pr2/smoke.mjs
```

The smoke script needs the API on port 8000, the local chain on 8545, JukeCoin deployed at the configured address, matching backend/frontend address settings and at least one imported audio track. It reads existing `.env` files without printing their secrets. It refuses non-loopback services or chains other than 31337. It uses a newly generated wallet funded from Hardhat account 19, creates a `pr2qa_<timestamp>` user, and records real local-chain test transactions. It does not reset the chain. QA users and their plays remain in the local database for inspection; each rerun creates another QA user and wallet. No real funds are involved.

Windows notes from this run: `npm` selected `npm.ps1`, which PowerShell's execution policy blocked; `npm.cmd` worked. The sandbox could not start the Store-installed Python, and Hardhat could not acquire a compiler cache lock under AppData. Both suites passed when run with the required sandbox approval. These were environment issues.

## Browser acceptance checklist

Keep the existing blockchain and Django terminals running. Start the frontend with `npm.cmd run dev` in `frontend` if needed. Open `http://localhost:5173` using a browser with MetaMask. Use only a funded Hardhat test account on chain 31337. The existing Vite server responds on `localhost`; `127.0.0.1:5173` was not listening in this setup.

### Account flow

- [ ] Logged out: visiting `/dashboard` sends you to `/login`.
- [ ] Register: mismatching confirmation passwords show an error without creating an account.
- [ ] Register: a weak password and an existing username show the appropriate field errors.
- [ ] Register with a fresh test username and a strong password: dashboard opens and shows your username.
- [ ] Reload the dashboard: the signed-in session is restored.
- [ ] Visit `/login` or `/register` while signed in: you return to the dashboard.
- [ ] Log out: you return to login and cannot access the dashboard with the old session.
- [ ] Wrong password shows an error; the correct password signs you in again.

### Wallet and faucet

- [ ] Without MetaMask (a separate browser/profile is sufficient): the installation message appears and play buttons are disabled.
- [ ] With MetaMask: reject the first Connect Wallet request. The app shows the cancellation and permits another attempt.
- [ ] Connect a funded Hardhat account. If MetaMask is on another network, the switch button is displayed; switching puts you on chain 31337 and shows the selected address and JUKE balance.
- [ ] Use a fresh account with zero JUKE: play buttons are disabled and the app explains that tokens are needed.
- [ ] Reject a faucet transaction: the app exits the busy state without changing the JUKE balance.
- [ ] Approve a faucet transaction: the balance becomes 1,000 JUKE and the app displays success.
- [ ] The faucet button becomes disabled and shows the next claim time.
- [ ] Switch to another authorized account and back: the address, balance and faucet cooldown update to the active account.
- [ ] Switch away from Hardhat and back: the wrong-network prompt and wallet state update correctly.

### Music and paid playback

- [ ] Imported song titles and artists appear in the library.
- [ ] Reject a Play transaction: the app shows the cancellation, the balance does not change, and you can try again.
- [ ] Approve Play: preparing, wallet confirmation, mining and verification states resolve to the player. Only one purchase can be submitted at a time.
- [ ] Balance falls from 1,000 to 999.999 JUKE; the recording is audible and the progress/time display advances.
- [ ] If browser autoplay is blocked, Start playback appears and begins the recording when clicked.
- [ ] No seek or replay controls appear. Stop removes the player; natural completion also removes it.
- [ ] Starting the same song again through the app requires a new payment and deducts another 0.001 JUKE. The separate signed-URL replay failure described above remains.
- [ ] Starting a different song stops the previous player and charges for the new song.
- [ ] Open `/media/music/<filename>` directly on the backend: audio is not publicly served.

### Error recovery

- [ ] Temporarily stop your backend, then reload the library: an error and Try again button appear. Restart the backend and click Try again; tracks return.
- [ ] To test verification retry, use browser DevTools request blocking to block `/api/plays/*/confirm/` **before** paying. After the payment mines, the app should offer Retry verification. Unblock the request and retry: playback starts without a second token burn. Block the outgoing request, rather than losing a response after the server has already confirmed it.
- [ ] Temporarily stop your blockchain and attempt a faucet/payment action: an error is shown and the UI leaves the busy state. Restart the chain and redeploy JukeCoin before further tests. Restarting the chain clears its state; MetaMask may require clearing local activity/nonce data as described in the README.

Do not mark the PR's frontend integration checklist complete until the browser checks pass. No GitHub comments, reviews or checklist edits were submitted by this test run.
