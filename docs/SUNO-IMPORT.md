# Registering with a Suno link

This guide describes the current web flow within the scope of main `180b0a4` and [Wiki Requirements 2.1](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements). For setup and recorded results, use the [documentation index](README.md).

The Upload screen has two options:

| Option | Required information | Playback |
| --- | --- | --- |
| Audio URL | Public HTTPS audio file URL, title, artist | The existing individual and synchronized global player |
| Upload from Suno | Suno song/share link and a playable audio URL of the same recording | Suno preview; a direct audio URL for individual/global playback |

For Suno tracks to play in the synchronized global broadcast, a playable audio URL
of the same recording is also required. The iframe alone is not a global audio
source; no external seek or automatic queue control is sent to the Suno preview.

## Setup

1. Apply the backend migrations; `0006_song_source_url` adds the Suno source field:

   ```powershell
   cd backend
   .\.venv\Scripts\python.exe manage.py migrate
   ```

2. Deploy the current CommunityJukebox contract with the platform treasury address.
   The constructor takes no broadcast interval. Local deployment from `contracts/`:

   ```powershell
   npm.cmd run deploy:jukecoin:local -- --parameters ignition/parameters.local.example.json
   ```

   The example parameters select the local test treasury; for any other deployment,
   set the target wallet explicitly. The contract includes the `registerSunoSong`,
   `supportsSunoImport` and `sunoSource` interfaces.
3. Match the RPC, chain ID and new contract address across the backend, frontend and
   keeper; restart the services. If local rooms will also be used, deploy the current
   LocalJukebox with the same registry. The [main setup](../README.md#setup) and the
   [local setup](LOCAL-JUKEBOX.md) explain the details.

A new contract does not carry over old token balances, registrations or rounds. On an
old fee model, the web client refuses paid actions, including Audio URL registration,
without sending them to the wallet; on a supported old deployment, free listening,
balance reads and admin reads stay available. On a deployment without the Suno
feature, the Suno controls are also disabled. `npm run demo` from the repository root
prepares the current contracts and migrations; every start renews the demo
chain/database. Use the startup output for the addresses.

## User flow

1. Sign in as the demo user who will register the song and select that user's linked MetaMask wallet.
2. Choose **Upload → Upload from Suno**.
3. Paste the song's `https://suno.com/song/<id>` address or its `https://suno.com/s/<code>`
   share address. `https://suno.com/embed/<id>` is also accepted.
4. Click **Load Suno song**. A short link is resolved when possible; the source address
   is converted to the standard `/song/<id>` form. If Suno provides them, the title and
   artist are filled in. If the page's public metadata contains a direct Suno CDN audio
   URL, it is also filled in and checked in the browser. Silence placeholders and
   protected streams are not used.
5. If metadata access is blocked, you can enter the title/artist manually with the full
   song link. If a short link cannot be resolved, open it with **Open on Suno** and copy
   the full `/song/` link from the address bar here. The application shows an
   explanation for this.
6. Check that the track is correct with the Suno preview. Suno may ask you to sign in.
7. In the **Playable audio URL for this Suno song** field, enter a direct, public HTTPS
   audio address of the same recording. A Suno page address, a `blob:` URL, a local file
   path or an MP3 address that refuses access is not suitable for this field.
   A Google Drive sharing link to an audio file of the same recording can also be used;
   the file must be public and smaller than 20 MB. See the [Drive audio guide](DRIVE-AUDIO.md).
8. With **Check audio URL**, the browser finds the actual duration. The recording must
   be 15–300 seconds long. Check the title/artist.
9. Confirm **Register Suno song from wallet** in MetaMask. The total registration fee is
   **10 JUKE, once**, paid directly to the platform wallet; there is no separate fee for
   linking the source, and no JUKE is burned.
10. A **Suno source** link appears in the Library, Profile and playlist rows.
    An individual listen transfers 1 JUKE to the uploader. The three-whole-song global
    round, the 15-second cutoff, the ban on immediately repeating the previous round's
    songs, Golden Vote priority and the payout/refund rules for normal votes are the
    same as for other audio URLs. There is no fitting into a fixed time budget. The
    Suno preview does not count as a paid listen.

This version does not add uploading an MP3 file from the computer or automatically
transferring the file elsewhere. A downloaded MP3 does not create a public URL by
itself. If no usable audio address exists yet, the register button stays disabled and
no fee is charged. When an MP3 is provided, serving it at an accessible address for the
broadcast must be completed separately.

## Acceptance scenarios

- Choose an accessible Suno song that you are allowed to use for testing, and its short
  share link. The correct song page and preview should open; if metadata is provided,
  the title should be filled in automatically. Access to the external source may change.
- The `/song/` and `/embed/` addresses of the same song should resolve to the same
  standard source URL.
- A fake `suno.com.evil.test` host, a URL containing a username/password, and a Suno
  profile or playlist page should be rejected. Redirects outside Suno must not be followed.
- Entering a Suno page in the playable audio field should show an explanation and must
  not enable registration.
- A 403/unreachable audio address must not pass duration validation. No payment should start.
- When registering with a correct audio address, the source and the audio URL should be
  stored separately on-chain, and only one registration fee should be charged. For
  normal Audio URL registrations, the source should be empty.
- After validating in Suno mode, switching to Audio URL should clear the old source,
  preview and duration. When the URL changes, the duration should be validated again.
- If the page is reloaded and a pending registration is checked, no second payment
  should be sent for the same action. A receipt belonging to another source/song must
  not be accepted.
- Cast a normal vote for an eligible Suno track in a clean target round. Selection
  should follow Golden Vote priority, normal vote order and rotation; if selected, the
  track should play in full in the normal global player and the vote proceeds should
  go to the uploader. The JUKE for unselected normal votes should be refunded in full.
  A failed wallet confirmation must not charge a fee.

The API reads Suno HTML metadata only from the allowlist. There is a limit of at most
four requests per redirect chain, four seconds per request and a two-MB response. No
audio downloading/proxying, storage of Suno passwords/cookies or decoding of protected
streams takes place.

## Validation record

Current automated results and pending manual checks are in the
[Wiki Test Report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report).
The short-audio/fixed-round observations from the earlier Suno development belong to
the [historical QA report](../qa/web/TEST-REPORT.md); they cannot be used as acceptance
of the current 15–300-second rule or the current wallet flow.

In a new manual trial, record the commit, the source and playable audio URLs, the
contract/epoch, the target round, the transaction hashes, the recipient of the 10 JUKE
registration fee, the listen/vote/refund outcome and audio playback. The
[payment guide](PAYMENT-TESTS.md) gives the expected balance changes.
