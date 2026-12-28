# Telegram personnel integration: safe activation

The site is the authoritative personnel application. The bridge and scheduled
salary/attendance actions start disabled; an ordinary deployment does not
change any account permissions or personnel records.

## Direct read-only source
1. In Railway, set the backend's `STAFF_SHEET_READ_CREDENTIALS` to a service
   account credential with read-only access to the intended spreadsheet, and
   `STAFF_SHEET_ID` to that spreadsheet's ID. Do not put credential contents in
   source control, the frontend, screenshots, or chat.
2. Keep `STAFF_SHEET_DIRECT_ENABLED` unset/false. The established source
   (`STAFF_SHEET_BRIDGE_URL` / `STAFF_SHEET_BRIDGE_TOKEN`) continues unchanged.
3. As the site owner, open Техраздел → Диагностика → Персонал → Прямое чтение таблицы,
   choose **Проверить прямое чтение таблицы**. This performs validation only;
   compare counts for each server and the log count against the intended source.
4. Only after a successful verified preview, set
   `STAFF_SHEET_DIRECT_ENABLED=true`, redeploy, and verify another preview.
   The direct account uses the Google spreadsheets.readonly OAuth scope. Any
   separately authorized table-write mode remains under the site's existing
   sync settings, never under the Telegram bot.

## Telegram service
1. Generate a new dedicated random bridge secret (at least 32 characters) and
   store the identical value in both services as
   `STAFF_TELEGRAM_BRIDGE_SECRET`. Set the site's optional
   `STAFF_TELEGRAM_BOT_USERNAME` to the verified bot username.
2. The bot uses `STAFF_TELEGRAM_BRIDGE_URL` pointing to the backend origin,
   not a URL with a trailing /api. Keep the bot disabled until the direct
   site source and migration parity are verified.
3. Keep the normal bridge and bot disabled. Only for a reviewed legacy
   migration, explicitly set `STAFF_TELEGRAM_MIGRATION_ENABLED=true`. The
   authenticated bot migration client may stage batches at
   `/api/personnel/telegram/migration/stage`; a successful stage changes no
   staff records. The owner opens Техраздел → Диагностика → Персонал → **Старые привязки
   Telegram**, loads the staged batches and reviews each account, chooses only
   confirmed candidates, requests a fresh preview and explicitly confirms.
   The UI calls GET `/migration/staged`, POST `/migration/staged/preview` and
   POST `/migration/staged/apply` with exact selected indices, corresponding
   preview hash and `confirm:true`. These paths are relative to
   `/api/personnel/telegram` and use the owner's normal site session; the bot
   secret cannot approve an import. Application requires the direct-source gate and credentials.
   Review blocked or conflicting mappings manually; historical purchase
   requests are not imported, and no balances are debited. Disable the
   migration gate after the approved import is reconciled.
4. Set `STAFF_TELEGRAM_BRIDGE_ENABLED=true` only after successful direct
   source and migration verification. Verify authenticated and disabled/denied
   requests. The bridge requires both explicit gates and credentials at runtime.
   Existing uncertain identities require explicit owner review of legacy
   mappings or a new one-time site account link. Staff can open Personnel →
   Telegram, generate a one-time code and send the displayed /link command
   only in their actual private bot chat. The code is not an account password.
5. The bot's external hourly tick calls the site for read-only source
   reconciliation and notifications; no resident scheduler is required.
   Remove old direct Sheets access from the bot only after verified migration.
6. Only after validating historical cutover dates, parity and duplicate
   prevention, set `STAFF_TELEGRAM_AUTOMATION_ENABLED=true` for the optional
   scheduled salary/attendance system jobs, and activate the bot.

An operator may leave either integration disabled while permissions, personnel
and the existing website synchronization continue working. Do not enable
automation as a side effect of validating credentials or deploying code.

## Complete historical archive (before bot cleanup)

- Keep the normal bot and bridge locked. Provide a **stable**, dedicated
  `STAFF_ARCHIVE_ENCRYPTION_SECRET` in the site backend; never rotate/remove it
  without an authenticated archive re-encryption/backup plan. The archive is
  encrypted at rest and kept on the site's persistent admin volume.
- Enable only the narrow `STAFF_TELEGRAM_MIGRATION_ENABLED` gate for export;
  the bot sends an exhaustive immutable SQLite manifest and bounded chunks to
  `/api/personnel/telegram/archive/{begin,chunk,seal}` using the trusted shared
  bot secret. Retries are exact; a differing chunk or missing rows cannot seal.
- The owner opens Техраздел → Диагностика → Персонал → **Полный архив Telegram** and compares
  the expected/received row counts for every table, the source SHA-256, and
  manifest SHA-256. A sealed archive was independently rehashed by the server.
  The owner explicitly confirms only a verified exact manifest. The receipt
  must be independently read via the authenticated `/archive/receipt` endpoint
  and compared to the frozen source archive before any cleanup is considered.
- The archive includes every table, ordered rows, BLOBs, empty tables and
  schema provenance. Unknown/operational records stay encrypted and only their
  counts/hash appear in the owner summary. History is accessible from the
  separate read-only **История Telegram** panel under Personnel → Журнал;
  ordinary access uses fresh verified profile/role and the selected server.
  This is historical evidence, not replayed balances, requests, or warnings.
- Telegram attachment references are counted and preserved; the actual media
  binaries are not contained in the SQLite export. Keep the existing bot token
  and proof channel/media access. Do not clear the original database solely
  because a stage succeeded; wait for an accepted, reverified exact receipt,
  live evidence parity, and a recoverable backup.
- For a server-to-server credential transfer (instead of manual environment
  insertion), configure the backend's stable `STAFF_SHEET_ENCRYPTION_SECRET`,
  exact `STAFF_SHEET_TRANSFER_EXPECTED_ID` and
  `STAFF_SHEET_TRANSFER_EXPECTED_EMAIL_SHA256` (hash of the approved service
  account's normalized email). Explicitly enable only
  `STAFF_SHEET_CREDENTIAL_TRANSFER_ENABLED` and the migration gate. The original
  credential is sent only from the authorized old bot to the intended backend
  over HTTPS, never printed, and stored encrypted without replacing a different
  configuration. Verify `/source/credential-preview` and the owner's direct
  source preview before switching to direct reads. Disable the transfer gate
  immediately after proof. The direct/bridge/automation gates remain separate.
