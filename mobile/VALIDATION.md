# Mobile validation

The app ports the web client's screens and behavior to native React Native
components. It was checked on Windows on 12 November 2026.

## Completed

- TypeScript compilation (`npm run typecheck`).
- ESLint, including React Hook dependencies (`npm run lint`).
- 19 automated tests (`npm test`): API headers and validation errors, authentication
  errors, empty logout response, network/abort errors, reservation and payment
  sequencing, rejected wallet requests, saved transaction hashes, mining timeout,
  storage failure after broadcast, verification retry and corrupt recovery data;
  Metro routing of credentials, request bodies, signed stream URLs, audio and RPC;
  serving only the configured generated Android APK for device installation.
- Expo dependency compatibility (`npx expo install --check`).
- Android and iOS JavaScript bundles (`npm run bundle:check`).
- Android native project generation, including wallet package visibility and return
  scheme, local HTTP configuration, native secure storage and playback-only audio.
- Android debug APK compilation (`app:assembleDebug`, x86_64) succeeded. The
  generated APK is `android/app/build/outputs/apk/debug/app-debug.apk` (ignored by
  Git). The native CMake plugin sets a 240-character object-path limit so CMake
  hashes generated paths before they exceed Windows' filename-length limit.
- An ARM64 Android phone development APK also compiled successfully. The APK's
  native library directory was checked for `arm64-v8a`. A copy is available at
  `builds/jukebox-android-arm64-development.apk` (ignored by Git).
- Live API health and chain-ID requests through Metro's development routes returned
  HTTP 200. The user confirmed that `/api/health/` on Metro's LAN address returns
  `{"status":"ok"}` in the physical Android phone's browser.
- Expo Go mode now has an explicit `start:go` command. Its live Android manifest
  returned HTTP 200 with SDK/runtime version 58 and the expected LAN bundle host.
  Wallet return links now select Expo Go's URI or the native `jukebox://` scheme
  according to the runtime. Actual Expo Go wallet signing remains a device check.

## Limits

- Windows Application Control explicitly blocks the installed `hermesc.exe`, even
  outside the sandbox. Full `npm run export` therefore cannot generate Hermes
  bytecode here. JavaScript bundle validation uses Expo's supported `--no-bytecode`
  option for checking the source; it does not change the app's normal Hermes runtime.
- Wallet integration requires setting `EXPO_PUBLIC_WALLETCONNECT_PROJECT_ID` in
  `mobile/.env`. A project ID is now configured; wallet signing still needs device
  validation.
- Expo does not generate the iOS native project on Windows. Its JavaScript bundle
  was checked here; native iOS generation/compilation needs a supported build host.
- Visual parity, app-to-wallet return behavior, signing and audible playback still
  need device validation. The native UI was implemented from the web styles; no
  screenshot comparison or real mobile transaction is claimed by the unit tests.
  The initial checks ran without a connected device; a later physical-phone
  browser check confirmed the development API's Wi-Fi connectivity.
- Metro reports export-map fallback warnings in transitive `@noble/hashes` and
  `multiformats` dependencies. Both JavaScript bundles still compile.
- `npm audit --omit=dev` reports three moderate entries in the Expo/fingerprint/
  minimatch dependency chain. Its proposed fix is an incompatible Expo downgrade,
  so no forced downgrade was applied.

The setup commands and device acceptance checks are in [README.md](README.md).
