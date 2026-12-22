# RadioJuke mobile

React Native + Expo prototype for the same Django API and CommunityJukebox
registry/token deployment as `frontend/`. It retains the individual playback
flow; the newer global/local jukebox web features are not mobile screens.
The login, registration, library, wallet panel, faucet, paid playback, loading/error
messages, and light/dark palettes were built for the earlier individual-play web
prototype; they do not establish parity with the current web interface. These are native
views and native audio playback. WalletConnect opens MetaMask Mobile instead of
using the browser's injected wallet.

## Requirements

- Node.js 22.13+ (22.x), 24.3+ (24.x), or a newer version supported by React Native.
- Android Studio, its JDK and an Android emulator or USB-connected Android phone
  for a local Android build. For local iOS builds, use macOS and Xcode.
- MetaMask Mobile on the device used for wallet testing.
- A public WalletConnect project ID from [Reown Dashboard](https://dashboard.reown.com/).
  Account creation is done by you; no private wallet key belongs in the app's environment.
- The existing backend and deployed CommunityJukebox contract, with recordings
  registered and indexed on that deployment. Importing a local audio file alone
  does not register its uploader on-chain or make it eligible for payment.

Two launch modes are available. `npm.cmd start` (or `npm.cmd run start:go`) targets
Expo Go; `npm.cmd run start:dev` targets the installed RadioJuke development build. Expo Go must support
SDK 58, matching this project. Wallet callbacks use Expo Go's launch URI in Expo
Go and `jukebox://` in the RadioJuke development build. Internet access is needed
for WalletConnect's relay even when Django and Hardhat are local. Wallet signing
and return behavior still need validation on the device used for testing.

Current scope and evidence are in the [documentation index](../docs/README.md)
and [wiki test report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report).
[VALIDATION.md](VALIDATION.md) preserves historical prototype checks; its local
build observations are not a newly tested mobile release or a shipped APK.

## 1. Start the shared backend and chain

From the repository root, in separate PowerShell terminals:

```powershell
cd contracts
npm.cmd run node -- --hostname 0.0.0.0
```

After the node is ready, deploy the registry/token in another terminal. The local
parameter example selects public Hardhat account 17 as the platform treasury;
choose the intended treasury explicitly for another deployment.

```powershell
cd contracts
npm.cmd run deploy:jukecoin:local -- --parameters ignition/parameters.local.example.json
```

In `backend/.env`, add the API host used by your device to `DJANGO_ALLOWED_HOSTS`:

```dotenv
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1,10.0.2.2,192.168.1.50
```

Replace `192.168.1.50` with your computer's LAN IP, or omit it for emulator-only
testing. Native requests do not require adding a CORS origin. Keep the backend's
`CHAIN_RPC_URL=http://127.0.0.1:8545`; the backend runs on your computer.

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py migrate
# Optional legacy local-file import (not on-chain registration):
.\.venv\Scripts\python.exe manage.py make_demo_tracks
.\.venv\Scripts\python.exe manage.py sync_music
.\.venv\Scripts\python.exe manage.py runserver 0.0.0.0:8000
```

For paid playback, first register the recording on the current registry using
the web upload flow and let the API index it. The API refuses reservations for
unregistered recordings or entries from a previous deployment. The playback
client uses the reservation's registry song ID, which can differ from its database ID.

Expose these development servers only on a trusted local network. Hardhat's
printed test keys are public and must never hold real assets.

## 2. Configure the mobile app

```powershell
cd mobile
npm.cmd ci
# First setup only, if .env does not already exist:
Copy-Item .env.example .env
```

Set `EXPO_PUBLIC_WALLETCONNECT_PROJECT_ID` in `mobile/.env` to your Reown project ID.
Keep `EXPO_PUBLIC_JUKECOIN_ADDRESS` equal to the address printed by deployment and
the backend's `JUKECOIN_ADDRESS`. Registration, login and library browsing work
without a WalletConnect ID; the wallet panel explains that it is unconfigured.

Choose addresses for where the **app and wallet** run:

| Device | `EXPO_PUBLIC_API_URL` | `EXPO_PUBLIC_CHAIN_RPC_URL` |
| --- | --- | --- |
| Android emulator, backend on this PC | `http://10.0.2.2:8000/api` | `http://10.0.2.2:8545` |
| Physical Android/iPhone on the same Wi-Fi, using Metro's development routes | `http://192.168.1.50:8081/api` | `http://192.168.1.50:8081/chain-rpc` |
| iOS simulator, backend on the same Mac | `http://localhost:8000/api` | `http://localhost:8545` |

For wallet tests on a physical phone, use the LAN address for the RPC as well;
`localhost` and `10.0.2.2` do not point to your PC from that phone. If the wallet
runs on a different device from an emulator/simulator, use a LAN RPC reachable
from both devices. Keep both devices on the same network and allow the chosen
development ports through your existing firewall rules.

Metro's development middleware forwards `/api/` to Django on `127.0.0.1:8000` and
`/chain-rpc` to Hardhat on `127.0.0.1:8545`. This lets the phone use the same port
as its development bundle when it cannot reach the Python server directly.
The original Host header is preserved so signed stream URLs use the reachable
Metro address. Keep Metro running while using these routes and use its actual
port if it differs from 8081. Deployed apps should use their deployed API/RPC
addresses directly; this proxy is only part of the development server.

`EXPO_PUBLIC_ALLOW_HTTP=true` permits Android cleartext HTTP for local development.
The iOS configuration allows local networking. Use HTTPS/WSS service URLs and
set this flag to `false` for a deployed app. Changing native options or the custom
scheme requires a new native build. Public environment variables are compiled
into the client; never put private keys or Django secrets in them.

## 3. Build and launch

Start an Android emulator in Android Studio or connect a phone with USB debugging:

```powershell
cd mobile
# If these are not already configured in your Windows environment:
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
npm.cmd run android
```

This generates the ignored `android/` directory, builds and installs the development
app, and starts Metro. Subsequent development sessions can use:

```powershell
npm.cmd run start:dev
```

Open the installed **RadioJuke development app**. Scan Metro's development-build QR
code when using a physical device. Restart Metro after changing `.env` values.

### Running with Expo Go

Stop any existing Metro instance in its terminal, then run:

```powershell
npm.cmd run start:go -- --clear --port 8081 --host lan
```

In an Expo Go version compatible with SDK 58, scan the new Expo Go QR code or
open `exp://<PC-LAN-IP>:8081` using its manual URL entry. The `exp://` URL is the
Expo Go project address; the `/api/` and `/chain-rpc` URLs above remain HTTP
service addresses. A QR generated in development-build mode targets RadioJuke.

### Physical Android phone

The emulator address `10.0.2.2` cannot reach your PC from a physical phone. Use
`http://<PC-LAN-IP>:8081/api` and `http://<PC-LAN-IP>:8081/chain-rpc` for the mobile
API and RPC settings, add that IP to the backend's allowed hosts, and keep the
phone and PC on the same Wi-Fi. Start Metro with `npm.cmd start -- --clear`, then
open `http://<PC-LAN-IP>:8081/api/health/` in the phone's browser and confirm that
it returns `{"status":"ok"}`.

Install **RadioJuke's development build on the phone**. You can connect it by USB,
enable USB debugging on the phone, and select that device with:

```powershell
npm.cmd run android -- --device
```

Alternatively, place an ARM64 development APK at
`builds/jukebox-android-arm64-development.apk`. Metro serves that generated file
at `http://<PC-LAN-IP>:8081/jukebox-development.apk`, allowing installation from
the phone's browser over Wi-Fi. The route serves only that file. The emulator's
x86_64 build is not suitable for ARM64 phones. Open **RadioJuke**, then select Metro's running development server or
enter `http://<PC-LAN-IP>:8081` in its development launcher (use the actual port
printed by Metro). Select the launch mode that matches the app installed on the
phone: `npm.cmd run start:dev` for RadioJuke or `npm.cmd start` for Expo Go.
MetaMask Mobile should be installed on the same phone for app-to-app wallet signing.

On macOS, `npm run ios` builds the iOS app with Xcode. On Windows, an iOS development
build requires a Mac or your own [EAS Build](https://docs.expo.dev/build/introduction/)
account and Apple signing configuration. `eas.json` includes `development`,
`simulator`, and `preview` profiles; no remote builds are submitted automatically.

## 4. Wallet and playback

1. Register or log in using the same credentials as the web client.
2. Tap **Connect Wallet**, choose MetaMask, and approve the WalletConnect connection.
3. Add/select Hardhat Local in MetaMask Mobile: chain ID `31337`, symbol `ETH`,
   RPC URL matching the device-accessible address above.
4. Import a funded test account from the Hardhat node output into MetaMask Mobile.
5. Return to RadioJuke, claim **1,000 JUKE** if eligible, then approve a **1 JUKE**
   payment for a registered song. That JUKE goes directly to its registered uploader.
6. The app waits for mining, asks Django to verify the receipt, and opens its signed
   stream in a native player with progress and Stop. There are no seek/replay controls.

Tapping the displayed wallet address opens wallet account management. Account and
network changes update balances; returning from MetaMask refreshes the wallet.
The login token is held in native secure storage. A broadcast payment hash is
saved separately per app user so mining/verification failures or an app restart
can offer **Retry verification** without broadcasting another payment.

Each claim/play is an on-chain transaction and
needs the selected network's native currency for gas. Hardhat ETH and faucet
JUKE are test assets. Individual playback costs 1 JUKE, registration costs
10 JUKE paid to the platform, and no application fee burns JUKE. See the shared
[payment guide](../docs/PAYMENT-TESTS.md) for all web fees and acceptance checks.
Restarting Hardhat clears its chain; redeploy the registry/token and
clear stale wallet activity/nonce data if necessary.

The existing backend permits repeated downloads of a valid signed stream URL
within its lifetime, and cannot reissue the stream URL after a confirmation
response has already been consumed/lost. These server limitations also apply to
mobile; hiding player controls does not fix them.

## Checks

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npx.cmd expo install --check
npm.cmd run bundle:check
# Full Hermes bytecode export on a machine that can execute the compiler:
npm.cmd run export
```

Tests cover Django headers/error handling, reservation, cancelled requests,
transaction hash persistence, mining failures and confirmation retry. `bundle:check`
compiles both Android/iOS JavaScript bundles without running the native Hermes
bytecode compiler. Neither bundle export nor these tests substitutes for a device run.

On a device, check login persistence/logout, both color schemes, small-screen and
keyboard layout, wallet cancellation, network/account switching, faucet cooldown,
exact JUKE deductions, audio progress/Stop/end, and failed verification retry.

References: [Reown's React Native setup](https://docs.reown.com/appkit/react-native/core/installation),
[Expo native audio](https://docs.expo.dev/versions/latest/sdk/audio/), and
[Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/).
