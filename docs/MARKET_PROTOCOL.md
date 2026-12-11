# Share code protocol (`/v1/market`)

A player turns part or all of a loadout into a short share code
(`RL-XXXX-XXXX`). Anyone with the code can look it up in the app, see the
share's details and import it. There is no web page for a code. A listing
is unlisted (reachable by its code only) unless its author asks for the public
market: the first public request is reviewed by a moderator, then the listing
can be browsed and searched ([Public market](#public-market)). The public
market is off until the operator sets `MARKET_PUBLIC=on`; share codes work
either way.

The bundle is the same `resonance-logs-share` format as a share file
([`SCHEME_SHARING_DESIGN.md`](SCHEME_SHARING_DESIGN.md) §3). The server stores
it opaquely and only checks its envelope. The envelope cases live in
[`market-fixtures.json`](market-fixtures.json). The server test suite
(`bptimer-main/apps/server/tests/fixtures/market-fixtures.json`, a copy) and the
client test suite both read them; update all three together.

## Identity

- Writes authenticate with the anonymous client token from `POST /v1/clients`
  (`Authorization: Bearer <token>`), the same token as team sharing and HP
  reports. Unlike those, market requests do not consume the report rate limit;
  they have the daily quotas below.
- A listing belongs to the token that published it. Pages show a public author
  id instead (`玩家#XXXXXX`, 6 Crockford characters), never the token or the
  client id.
- The desktop client never passes the token over IPC. "Export / import author
  credential" in the app settings writes or reads a JSON file in Rust:

  ```json
  { "kind": "resonance-logs-bptimer-credential", "version": 1, "origin": "https://bptimer.cn", "token": "…" }
  ```

  An import is verified with `GET /v1/market/me/listings` before it replaces
  the stored token.
- `resonance-logs-cn/x.y.z` user agents older than `MARKET_MIN_CLIENT` get
  `426 upgrade_required` on writes.

## Codes

- 8 characters of Crockford Base32 (`0-9 A-Z` without `I L O U`, 40 random
  bits). Display: `RL-` + 4 + `-` + 4.
- Input is normalized the same way everywhere: trim, upper-case, drop spaces,
  `-` and `_` and a leading `RL`, read `I`/`L` as `1` and `O` as `0`.
- Lookups are rate limited per IP (default 30 per minute) against guessing.

## Upload

Publishing is two steps. Blobs first, then the listing that references them.

### 1. `PUT /v1/market/blobs/{sha256}`

The path is the lowercase hex sha256 of the body. The server recomputes it.

| `Content-Type`                   | Body                     | Limit                        |
| -------------------------------- | ------------------------ | ---------------------------- |
| `audio/wav`                      | One custom clip          | 2 MiB, PCM, 0.15 s to 30.5 s |
| `application/vnd.rl-share+gzip`  | The stripped bundle, gzip | 256 KiB gzip, 1 MiB inflated |
| `image/webp`                     | A screenshot or its thumbnail | 1 MiB (`MARKET_MAX_IMAGE`), still picture, ≤ 2560 px a side |

- `201` stores it; `200` means the blob already exists (uploads are
  idempotent). A blob nothing references is collected by the hourly job once
  it is 24 hours old (an upload waits that long for its listing).
- The stripped bundle is the file bundle with every `assets[].data` set to
  `""` and `fonts` set to `[]`. Share codes carry font names only; the
  importer uses a local font of the same name or the default font.
- Envelope checks on bundles: `kind` and `format` known; JSON depth ≤ 32;
  strings ≤ 4 KiB; no string starting with `data:`; no key named `secret`,
  `token`, `apiKey`, `password`, `packagePath` or `transformerPath` (any
  case); ≤ 2000 items; item kind `[a-z]+(\.[A-Za-z]+)+`, key ≤ 64 bytes,
  `v ≥ 1`, `(kind, key)` unique; `assets[].sha256` well formed with empty
  `data`; `fonts` empty. `alias`, `label`, `name` and `text` values are
  matched against the blocklist.
- Screenshots: the server reads the WebP header only (`VP8 `, `VP8L` or
  `VP8X`), never decodes, and refuses animations, EXIF and XMP metadata, and
  a RIFF size that does not match the file. The app re-encodes every picture
  in a canvas (up to 1920 px and 1 MiB), which drops any metadata the original
  carried. For a thumbnail it first encodes a baseline WebP with a long side
  of at most 480 px (≤ 64 KiB). On larger pictures it tries high-quality
  resampling at up to 640 px, then at 480 px, keeping the first WebP that
  fits the baseline's byte size. The baseline is the fallback.
- Each upload counts toward the author's storage quota (default 100 MiB of
  stored blobs).

### 2. `POST /v1/market/listings`

```
Idempotency-Key: <uuid made once per publish attempt>
```

```json
{
  "title": "S4 老二 机制提醒",
  "summary": "",
  "bundle_sha": "<sha256 of the gzip bundle>",
  "manifest": { … },
  "changelog": "",
  "app_version": "0.3.1",
  "visibility": "unlisted",
  "tags": ["S4", "老二"],
  "spec_cfg_id": null,
  "language": "zh-CN",
  "class_key": null,
  "domains": ["monster"]
}
```

→ `201 {"id": "k3j9…", "code": "AB12CD34", "display_code": "RL-AB12-CD34", "rev": 1, "review": "none"}`

- `visibility`: `unlisted` (default) or `public`, which starts as a review
  request (`review: "pending"`); `403 public_disabled` while the public
  market is off.
- `tags`: at most 8, each at most 12 characters; trimmed, inner spaces
  collapsed, duplicates dropped ignoring case and full/half width (fixture
  `tags`). Blocklisted like other text.
- `spec_cfg_id`: the talent stage the share is for; `null` fits every spec.
  The app sends the loadout's spec only when the share has skill-monitor
  content. `class_key` is informational.
- `language` (required): what the author's own text is written in (title,
  summary, custom voice text): `zh-CN`, `en-US` or `ja-JP`, the app's
  interface languages (`400 invalid_body` otherwise). The app asks for it on
  every new share, public or not, defaulting to its interface language.
  Listings published before the field existed took the `locale` of their
  latest manifest.
- `domains`: areas with monitored content (`skill`, `monster`, `live`,
  `damage`), for the market filter; unknown values are dropped.

- The bundle and every clip its `assets` name must be uploaded already
  (`409 blob_missing` otherwise). Clips of one version add up to at most
  30 MiB (`413 audio_quota_exceeded`).
- A repeated request with the same `Idempotency-Key` (from the same token,
  within 24 hours) returns the first answer and publishes nothing new, also
  when the two arrive at once: claiming the key, writing the listing or
  version and storing the answer are one transaction. The client keeps the
  key across retries of one attempt and makes a new one when the content
  changes.
- `title` 1–40 characters, `summary` ≤ 500, `changelog` ≤ 200. Title, summary,
  changelog, manifest strings and bundle texts are matched against the
  blocklist (`422 content_rejected`).
- `POST /v1/market/listings/{id}/revisions` takes `bundle_sha`, `manifest`,
  `changelog`, `app_version` and `domains`, and publishes version `rev + 1`
  under the same code (owner only). Visibility, tags, spec and language stay; a public,
  approved listing shows the new version right away.

### Manifest

What the share holds, shown before anything is downloaded (web page, lookup
card). Written by the publishing app in the author's language; ≤ 32 KiB as
compact JSON. The server checks that every item exists in the bundle.

```json
{
  "v": 1,
  "locale": "zh-CN",
  "kinds": { "dbm.skill": "Boss 技能提醒" },
  "items": [{ "kind": "dbm.skill", "key": "3310021", "section": "monster", "title": "撞球", "subtitle": "…" }],
  "voice": { "bindings": 2, "clips": 1, "clipBytes": 19244 },
  "whole": false,
  "truncated": 0
}
```

`section` is one of `skill`, `monster`, `live`, `damage`, `appearance`,
`layout`. When the list would exceed the size limit the app drops subtitles,
then trailing items, and records how many were left out in `truncated`.

## Reading

- `GET /v1/market/codes/{code}` → the latest version:

  ```json
  {
    "id": "k3j9…", "code": "AB12CD34", "display_code": "RL-AB12-CD34",
    "title": "…", "summary": "…", "author": "7QK2M0", "state": "active",
    "rev": 2, "kinds": { "dbm.skill": 2 }, "manifest": { … }, "changelog": "…",
    "bundle_sha": "…", "asset_shas": ["…"], "audio_bytes": 19244,
    "min_app": "0.0.0", "imports": 5, "created_at": 1795500000, "updated_at": 1795540000
  }
  ```

  It also carries `nickname`, `visibility`, `tags`, `spec_cfg_id`, `language`, `domains`,
  `likes`, the card figures (`item_count`, `voice_bindings`, `clip_count`,
  `whole`) and `images` (see [Screenshots](#screenshots)); `review`,
  `review_note` and `state_note` only reach the author. `404 not_found` for an
  unknown code, `410 gone` once it is deleted, purged or taken down. Cached for
  30 seconds.
- `GET /v1/market/blobs/{sha256}` serves a blob while the latest version of an
  active listing needs it, or while it is a screenshot of an active public
  listing (`Cache-Control: immutable`). Only the latest version keeps its
  files: publishing a version stops serving the previous one's bundle and the
  clips only it used (they are collected later), so a download that answers
  `404` right after an update looks the code up again. The client verifies
  every download against its sha256 and inflates the bundle (bounded).
  - The details page and the import wizard read the bundle as stored (clips
    keep their hash and size, no bytes): enough to list the contents and the
    voice lines, and to plan the import.
  - Importing the author's audio downloads each clip by its sha256, checks it
    and stores it in the phrase library on the desktop side; the clip bytes
    never go back into the bundle or through the window. (A file export
    still carries the clips inline, at most 30 MiB of distinct clips, the
    same limit as a version.)

## Public market

**States.** `visibility` is `unlisted` or `public`; `review` is `none`,
`pending`, `approved` or `rejected`; `state` (`active`, `hidden`, `deleted`)
is independent of both.

- Created public, or asked to become public (`edit` with
  `visibility: "public"`): `public/pending`. A listing approved before goes
  straight back to `public/approved`.
- Made unlisted again: `unlisted`; a pending request is withdrawn
  (`review: "none"`), an approval is kept for later.
- A moderator approves (`public/approved`) or rejects with a reason
  (`unlisted/rejected`, `review_note` shown to the author, who may ask again).
- Only the first public request is reviewed. Edits and new versions of an
  approved listing take effect at once (blocklist only); abuse is handled by
  reports and taking listings down.
- Only `public/approved/active` listings are browsable.

**`GET /v1/market/info`** → `{"public": true}`. The app shows the market and
the "make public" switch only when it is `true`.

### Screenshots

A public listing may carry up to 4 screenshots, each a picture and its card
thumbnail (both uploaded as `image/webp` blobs first):

- `POST /v1/market/listings` and `…/edit` take `images: [{full, thumb}]`, in
  display order; on `edit` the list replaces the screenshots (`[]` removes
  them), and leaving it out keeps them. They belong to the listing, not to a
  version.
- Only public listings carry them: `images` on an unlisted listing (or one
  being made unlisted) answers `400 images_need_public`. Made unlisted, the
  listing keeps them but shows them to nobody but its author; public again,
  they are back.
- Each blob must be an uploaded still WebP (uploads are by content, like
  bundles and clips: an author who uploads a picture someone else uploaded
  first can use it); a thumbnail is at most 64 KiB and 640 px a side; no
  picture twice (`422 invalid_image`, `409 blob_missing` for one not
  uploaded).
- The first public request is reviewed with its screenshots. Once approved,
  changing them takes effect at once like any edit (reports handle abuse).
- Listings carry `images: [{full, thumb, width, height}]` (the picture's
  size); browse cards carry `cover` (the first one) or `null`.

**`GET /v1/market/browse?q=&spec=&domain=&lang=&sort=&offset=&limit=`** (anonymous;
with a Bearer token every card also carries `liked`):

- `q`: up to 64 characters, split on whitespace into at most 5 terms that
  must all match. Matching is a substring test on text folded like the
  blocklist (case, full/half width, whitespace), built from the title,
  summary, tags, author nickname, and the manifest's item titles and kind
  names. Two-character Chinese terms work.
- `spec`: listings for that spec plus listings for every spec
  (`spec_cfg_id IS NULL`).
- `domain`: one of the four areas (`400 invalid_query` otherwise).
- `lang`: `zh-CN`, `en-US` or `ja-JP`, listings in exactly that language
  (`400 invalid_query` otherwise); empty or absent means any. The app
  shows every language by default.
- `sort`: `hot` (default), `new` (last update), `imports`, `likes`.
- `limit` ≤ 30 (default 20), `offset` ≤ 10000.

```json
{
  "items": [{
    "id": "k3j9…", "code": "AB12CD34", "display_code": "RL-AB12-CD34",
    "title": "S4 老二 机制", "summary": "", "author": "7QK2M0", "nickname": "青柠",
    "tags": ["S4"], "spec_cfg_id": null, "language": "zh-CN", "domains": ["monster"],
    "kinds": { "dbm.skill": 2 },
    "rev": 2, "item_count": 3, "voice_bindings": 2, "clip_count": 1, "whole": false,
    "min_app": "0.0.0", "imports": 5, "likes": 1, "liked": false,
    "created_at": 1795500000, "updated_at": 1795540000
  }],
  "next_offset": 20
}
```

`item_count` and `clip_count` are counted by the server from the bundle;
`voice_bindings` comes from the manifest. Cards carry no manifest: opening one
looks its code up.

**Hot.** Every hour `hot = (likes × 3 + imports in the last 14 days) /
(age in days + 2)^1.2` for browsable listings.

**`POST /v1/market/latest`** `{"ids": [...]}` (≤ 200, anonymous) →
`[{"id", "rev", "state", "visibility"}]` for the ids the server knows. The app
checks the shares it imported from for newer versions with it.

**Likes.** `POST /v1/market/listings/{id}/like` and `DELETE …/like` →
`{"likes", "liked"}`; once per token, idempotent, active listings only.

**Nickname.** `GET /v1/market/me/profile` → `{"author", "nickname"}` (`author`
is `null` until the token first publishes or names itself);
`POST /v1/market/me/profile` `{"nickname"}` (≤ 16 characters, blocklisted,
empty clears it). Shown instead of `玩家#XXXXXX` and searchable.

## Author endpoints

| Request                                  | Body                    | Answer                      |
| ---------------------------------------- | ----------------------- | --------------------------- |
| `GET /v1/market/me/listings`             |                         | The author's listings, with `review`, `review_note` and `state_note` |
| `POST /v1/market/listings/{id}/edit`     | `{title?, summary?, tags?, spec_cfg_id?, language?, visibility?, images?}` | The listing; `spec_cfg_id: null` makes it fit every spec. One transaction; the client sends `images` only when they changed |
| `DELETE /v1/market/listings/{id}`        |                         | `204`; the code answers `410` |
| `POST /v1/market/listings/{id}/imports`  | `{rev}`                 | `204`; counted once per token, listing and day |
| `POST /v1/market/listings/{id}/reports`  | `{reason, detail}`      | `204`; `reason` ∈ `abuse`, `copyright`, `broken`, `other` |

Changing someone else's listing answers `403 not_owner`; asking for the
public market for a taken-down listing answers `410 gone`.

## Limits

| Limit                         | Default    | Error                      |
| ----------------------------- | ---------- | -------------------------- |
| Blob uploads per token per day | 300       | `429 rate_limited`         |
| New listings per token per day | 10        | `429 rate_limited`         |
| New versions per token per day | 30        | `429 rate_limited`         |
| Reports per token per day     | 20         | `429 rate_limited`         |
| Likes per token per day       | 200        | `429 rate_limited`         |
| Nickname changes per token per day | 20    | `429 rate_limited`         |
| Code lookups per IP           | 30 / min   | `429`                      |
| Browsing and update checks per IP | 60 / min | `429`                    |
| Listings per author           | 50         | `403 quota_exceeded`       |
| Stored blobs per author       | 100 MiB    | `403 quota_exceeded`       |
| Audio per version             | 30 MiB     | `413 audio_quota_exceeded` |

Daily counters live in memory; a server restart resets them.

## Errors

Every error is `{"code": "...", "message": "..."}`. Besides the codes above:
`401 unauthorized` (unknown token; the client forgets it), `403 client_banned`,
`403 public_disabled` (public market off), `400 invalid_query`,
`400 invalid_sha`, `400 sha_mismatch`, `415 unsupported_media`,
`413 payload_too_large`, `422 invalid_bundle`, `422 unsupported_format`,
`422 invalid_audio`, `422 invalid_image`, `400 images_need_public`,
`422 invalid_manifest`, `400 missing_idempotency_key`.

The desktop client adds local codes for failures before or after the server:
`offline`, `bad_response`, `invalid_bundle`, `audio_mismatch` (a clip does
not match its recorded hash), `audio_quota_exceeded`, `corrupt_download`,
`invalid_audio` (a downloaded clip the phrase library does not take),
`invalid_code`, `no_credential`, `invalid_credential`, `io`.

## Moderation (admin listener only)

- `GET /v1/admin/market/listings?state=&limit=` — newest first, as summaries
  (no manifest, files or screenshots), with open report counts, storage
  totals and the author's client id (`state` also takes `purged`).
- `GET /v1/admin/market/listings/{id}` — one listing in full as its author
  sees it (manifest, files, screenshots in any visibility) plus the author's
  client id, for the details panel; it needs no place in the list (an old
  listing someone reported).
- `GET /v1/admin/market/blobs/{sha256}` — any stored blob, so moderators see
  the screenshots of a request that is not public yet.
- `GET /v1/admin/market/queue` — public requests waiting for review, oldest
  first.
- `POST /v1/admin/market/listings/{id}/approve` and `…/reject` `{note}` (a
  reason is required to reject) — `404` when nothing is pending.
- `GET /v1/admin/market/reports` — open reports.
- `POST /v1/admin/market/listings/{id}/hide` `{note}` — takes a listing down
  (the code answers `410`; the author sees the note) and resolves its reports.
  `…/restore` brings it back. Its files stay.
- `POST /v1/admin/market/listings/{id}/purge` `{note}` (required) — deletes a
  listing for good, in any state, author-deleted ones included:
  - the title, description, tags, kinds, search text and every version's
    manifest and changelog are cleared; `state` becomes `purged` with the
    note; only the id, the code (never handed out again), the author and the
    times remain;
  - its version files and screenshots are deleted at once (no 24-hour wait),
    except blobs another listing still uses; its reports are resolved;
  - the mirror is overwritten the same way, the WAL is checkpointed and the
    daily copy rewritten, so the text survives in none of them.

  Answers `{id, state, files_deleted}`; the code answers `410`.
- Banning an author reuses `POST /v1/admin/clients/{id}/ban`.
- The blocklist (`MARKET_BLOCKLIST`, one term per line, case and width folded)
  reloads with `POST /v1/admin/reload-config`.

Already imported content stays with the players who imported it; taking a
listing down only stops new downloads.

## Storage

Listings live in SQLite (`DATA_DIR/market.sqlite`, WAL, `secure_delete` on)
and blobs in content-addressed files (`DATA_DIR/market/blobs/ab/<sha>`). A
consistent copy of the database is written daily (and after a purge) to
`DATA_DIR/market-backup.sqlite`; back up that copy and the blob directory, not
the live database file.

What is freed when: an author's delete stops serving at once and its files are
collected by the hourly job (blobs uploaded less than 24 hours ago wait for
that age); a new version frees the files only the previous versions used the
same way; a purge frees them at once, also after the author deleted the
listing. A file counts as used while a listing that is not deleted or purged
lists it in its latest version or as a screenshot; older versions and deleted
listings keep their lists, so a purge finds and deletes every version's
files at once.

With `DATABASE_URL` set, every change is also mirrored one way into MariaDB
(`market_*` tables, `apps/server/migrations/0003_market_mirror.sql`) through
the same write-behind writer as reports and clients, so all data can be
queried in one database. The server never reads the mirror. Rows are full
images of the local rows (re-sent batches are harmless) and history is kept:
deleted listings stay with `state = 'deleted'`, versions and their blob lists
stay, collected blobs get `collected_at`; the hot score and search text are
not mirrored. Screenshots (`market_listing_images`,
`migrations/0004_market_images.sql`) are the current set only. A purge is the
exception to keeping history: the mirrored text is overwritten with the
cleared values in the same queue, seconds later. Rows that existed before the mirror was configured (or for a
different database) are copied once at start; `POST /v1/admin/market/resync`
copies everything again.
