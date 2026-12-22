# Google Drive audio links

The Upload → **Audio URL** field accepts `https://drive.google.com/file/d/<id>/view`
sharing links. The file must be shared as **Anyone with the link →
Viewer**; it must be a supported audio file **smaller than 20 MB**, and the
recording must be **15–300 seconds** long to register.

## Uploading and listening

1. Sign in with the application account and connect the matching wallet.
2. Paste the file's sharing link into the Audio URL field.
3. Validate it with **Check audio URL**. The link should be converted to the
   standard Drive audio address and the actual duration should be read. Fill in
   the title and artist.
4. Confirm **Register URL from wallet**: **10 JUKE** goes directly to the platform
   treasury wallet. Neither registration nor revenue distribution burns JUKE.
5. The new registration should appear in Library and Profile. When another user
   buys an individual listen, **1 JUKE** goes to the registered uploader. The global
   live broadcast is free; a normal global vote costs **1 JUKE**. The three-song
   round and the ban on back-to-back repeats also apply to Drive recordings.

Public Suno/Drive links do not prevent the file from being downloaded outside the
application. Deleting the source file or turning off sharing breaks playback.

## How the audio is served

The Drive preview page returns HTML. Because direct download links can trigger
cross-origin errors in the browser, the API streams the public file through
`GET/HEAD /api/sources/drive/audio/?id=<file-id>`. The MP3 is not saved to the API's
disk, the database or a media library. The address stored permanently on the chain
is Google's public audio address; the API's local address is not written to the chain.

The relay accepts only the fixed Google host and valid file IDs. It does not follow
redirects, and it does not send Google session cookies or user credentials.
Requests are bounded; seeking forward and backward with a single byte range is
supported. Private or sign-in-only files, non-audio responses and large files are
rejected. The upstream stream is closed when the connection closes.

Use the current API and the frontend's `VITE_API_URL` setting. The Drive relay does
not need a new migration or contract by itself; moving to the current fee model,
however, requires the new contract deployment described in the [README](../README.md#setup).

## Acceptance checks

- Validate a public audio file, register it, and play it both as an individual
  listen and in the live broadcast. Compare the listen and registration fees with
  the [payment guide](PAYMENT-TESTS.md).
- In the browser's network panel, check that a seek request returns `206` with the
  correct `Content-Range`, and that the HEAD response contains suitable type/size
  information.
- Try an invalid file ID, a folder link, a private file, an HTML response, a large
  file and a multi-range request. If audio validation fails, do not proceed to the
  registration confirmation.
- Backend tests cover public streaming, seeking, the size limit, HEAD, redirect
  blocking and connection closing for the relay. To run them again, use
  `python manage.py test` in the `backend/` virtual environment.
