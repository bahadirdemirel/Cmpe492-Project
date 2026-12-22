# Historical mobile prototype validation

**Recorded prototype work:** Windows checks on 12 November 2026, with build/device
follow-up observations recorded in this document. The report is preserved in
[commit `49d9934`](https://github.com/bahadirdemirel/Cmpe492-Project/commit/49d9934).
It is historical evidence, not validation of the current web interface or a newly
built mobile release.

The current implementation baseline is main `180b0a4`. Mobile retains individual
playback and WalletConnect behavior from the earlier prototype; global/local
jukebox, Golden Vote and the current web interface have not been ported or
accepted on mobile. [Requirements 2.1](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements)
and the [documentation index](../docs/README.md) describe current scope.

## Checks recorded at the prototype baseline

- TypeScript compilation and ESLint, including React Hook dependencies.
- 19 automated tests for API headers/errors, authentication, reservation/payment
  sequencing, rejected wallet requests, saved transaction hashes, mining timeout,
  storage failure after broadcast, confirmation retry and malformed recovery data;
  Metro routing of API/audio/RPC requests and the configured development APK.
- Expo dependency compatibility and Android/iOS JavaScript bundle generation.
- Android native project generation with wallet visibility/return scheme,
  local HTTP configuration, secure storage and playback-only audio.
- x86_64 Android debug APK compilation, including the CMake path-length plugin.
- An ARM64 Android development APK build, with `arm64-v8a` libraries checked.
- HTTP 200 API-health/chain-ID responses through Metro routes. A physical Android
  phone browser reached the development API health endpoint over Wi-Fi.
- An Expo Go Android manifest with SDK/runtime version 58 and runtime-dependent
  Expo Go versus `jukebox://` return links. Wallet signing itself remained unaccepted.

The APKs were generated locally in ignored build directories. They are not
versioned downloads or guaranteed to exist in a fresh checkout. Build from the
[mobile README](README.md) when a new development artifact is needed.

## Limits recorded at that time

- The Windows build host could not execute the Hermes bytecode compiler because
  of Application Control. JavaScript bundle checks used Expo's supported
  no-bytecode option; this did not establish a successful Hermes export.
- Native iOS generation/compilation was not performed on that Windows host.
- Native visual parity, audible playback, wallet signing and app-to-wallet return
  needed device acceptance. Phone-browser API reachability did not accept them.
- Metro reported dependency export-map fallback warnings while JavaScript bundles
  still compiled.
- A historical production-dependency audit reported three moderate entries in
  the Expo/fingerprint/minimatch chain. No forced incompatible Expo downgrade was
  applied. This is not a current dependency-audit result.

## Current setup and evidence boundaries

A fresh checkout must supply its own `EXPO_PUBLIC_WALLETCONNECT_PROJECT_ID` and
reachable API/RPC configuration; no ignored developer `.env` is part of delivery.
Current prototype playback uses the reservation's registry song ID and charges
1 JUKE directly to the registered uploader. The recording must be indexed on the
current CommunityJukebox deployment; local-file import alone is insufficient.
Application payments no longer burn JUKE. See [setup/payment notes](README.md).

The [wiki test report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report)
records current web/backend/contract evidence and pending manual acceptance.
Mobile is not a job in the main web CI workflow. Re-run the mobile README checks
and record commit, device/build, wallet behavior and playback before claiming
new mobile acceptance. This documentation update did not perform those checks.
