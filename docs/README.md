# Documentation index

**Implementation baseline:** main `180b0a4` / PR #11, 21 December 2026. Current
product rules are described in [Wiki Requirements 2.1](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements),
and the design and test mapping in [Traceability](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements-Traceability).
Results from earlier versions are not current acceptance evidence.

## Current setup and usage

| Document | Purpose |
| --- | --- |
| [Main README](../README.md) | General behavior, dependencies, deployment, demo and checks |
| [Frontend README](../frontend/README.md) | Web configuration, screens, source structure and build/test commands |
| [Requirements status](REQUIREMENTS-STATUS.md) | Implemented web scope, fees and open acceptance work |
| [Demo guide](DEMO-GUIDE.md) | Five accounts, wallet mapping, automatic rounds and preparation for manual tests |
| [Web tests](WEB-TESTING.md) | General web acceptance steps |
| [Payment tests](PAYMENT-TESTS.md) | Fees and recipients, Golden Vote, refunds and the payment block on older deployments |
| [Combined feature tests](COMBINED-FEATURE-TESTS.md) | Favorites vote draft, playlist order, local members, history and staff separation |
| [Local jukebox](LOCAL-JUKEBOX.md) | Room rules, invitations, admission and session/membership behavior |
| [Suno import](SUNO-IMPORT.md) | Registration with a source link plus a separate playable audio URL |
| [Drive audio](DRIVE-AUDIO.md) | Public files, relay and byte-range checks |
| [Mobile README](../mobile/README.md) | Setup of the earlier individual-listening prototype; not a mobile delivery of the current web features |

A global round consists of three whole songs; no duration-budget fitting is used.
Registration costs 10 JUKE, an individual listen 1, a normal global vote 1 and
opening a local room 100. Golden Vote splits its 10 JUKE into 1 for the uploader
and 9 for the platform. The local vote price is a whole number chosen by the room
owner (0 means free). Fees are never burned; native gas is separate.

## Design and validation evidence

The [Wiki home page](https://github.com/bahadirdemirel/Cmpe492-Project/wiki)
gives access to the UML, architecture, ERD, roles, API/contract reference and
operational limits. The [Test Plan](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Plan)
and [Test Report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report)
separate planned checks from recorded results. Full MetaMask/audio acceptance on
the newest deployment and real-environment/production checks are still open work.

## Historical records

| Record | Version and limits |
| --- | --- |
| [qa/web report](../qa/web/TEST-REPORT.md) | 14 December 2026, earlier fixed-duration broadcast and fee model; not a current test runner |
| [PR #2 report](../qa/pr2/TEST-REPORT.md) | 21 October 2026, file-listening/burn prototype; its old failed check is preserved |
| [Mobile validation](../mobile/VALIDATION.md) | November 2026 prototype work; old build/device observations, not current web or device acceptance |

Numbers, prices and environment observations in the old reports describe only the
stated historical version. The `qa/demo`, `qa/web` and `qa/pr2` tools have not been
adapted to the current model. For the current demo, run `npm run demo` from the
repository root; for manual tests, use the current guides above.
