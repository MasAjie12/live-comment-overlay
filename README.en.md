# Live Comment Overlay

**Language:** [Bahasa Indonesia](README.md) | English

A lightweight overlay for following **TikTok**, **YouTube**, **Twitch**, and **Kick** live streams in a small floating window on top of
other apps (for example games). It shows comments, current viewers, total viewers, and likes in real time.

> [Reporting problems](#reporting-problems).

Built with Electron, Preact, and TypeScript. It uses [`tiktok-live-connector`](https://github.com/zerodytrash/TikTok-Live-Connector)
for TikTok and [`youtubei.js`](https://github.com/LuanRT/YouTube.js) for YouTube.

## Features

- TikTok, YouTube, Twitch, and Kick can be connected **at the same time**. Comments from all of them appear in a single list; a source
  tag shows up automatically when several lives are active.
- **Several lives at once:** up to 6, including two YouTube lives on the same channel (e.g. a regular live and Shorts). Their
  comments are numbered (YT 1, YT 2) so you can tell them apart.
- Per-live stats: current viewers, total viewers, and likes.
- TikTok: gifts with their real images, gifter level badge, team badge (heart, when readable), and join notifications at the
  bottom. Gifts, follows, and shares appear as colored cards with a symbol, so they stand apart from normal comments.
- YouTube: Super Chats, Super Stickers, and new members appear as colored rows with the amount.
- Twitch: comments, emotes, roles (Host, Mod, VIP, Sub), Bits, subs, gifted subs, and raids. No login.
- Kick: comments, emotes, roles, subs, gifted subs, hosts, and Kicks, through an unofficial route.
- **Pin a comment:** hover a comment and click the pin icon. It stays above the list in the app, the OBS overlay, and the phone
  page until you unpin it. One at a time, and it does not change pins on TikTok, YouTube, Twitch, or Kick.
- **OBS overlay:** comments, gifts, follows, and shares can be shown to your viewers through a Browser Source with a
  transparent background. Bubble style, animation, and position are set in the app (see *OBS overlay*).
- **Phone monitor:** read comments in your phone's browser on the same WiFi (see *Phone monitor*).
- **In-app updates:** new versions are checked automatically, then downloaded and installed with one click.
- Always-on-top window with adjustable opacity, click-through mode, tray icon, and keyboard shortcuts.
- Lightweight: no database, no chat history on disk, no telemetry.

## Download

Download the Windows installer (Windows 10/11, 64-bit) from the **Releases** page of this repository:
`live-comment-overlay-setup-X.Y.Z.exe`. Double-click to install (no admin rights needed, installs for the current user).

The installer is not code-signed, so Windows SmartScreen may show "Windows protected your PC". Click **More info**,
then **Run anyway**. You can verify the file by comparing its checksum with the `.sha256` file on the Releases page:

```powershell
certutil -hashfile live-comment-overlay-setup-X.Y.Z.exe SHA256
```

If you do not want to trust a prebuilt installer, you can build it yourself from source (see below).

## Usage

1. Open the app.
2. **TikTok:** enter the username of someone who is live (with or without @, or paste the live link), then click **Hubungkan** (Connect).
3. **YouTube:** enter a live link (watch, `youtu.be`, `/live/`), a video ID, or an `@handle` / channel link, then click **Hubungkan** (Connect).
   For a handle or channel, the app looks for the stream that is currently live on that channel.
4. **Twitch and Kick:** click the platform in the *Tambah live* (Add live) row, enter the channel name or paste its link, then click **Hubungkan**.
5. **More lives:** click a platform in the *Tambah live* row. For two lives on the same YouTube channel,
   paste each video link, because an `@handle` only finds one of them.

Once connected, the input field turns into a status row. Click **Putuskan** (Disconnect) on the platform you want to stop.
(The interface is currently in Indonesian.)

### Shortcuts

| Shortcut | Action |
|---|---|
| Ctrl+Shift+O | Show / hide the overlay |
| Ctrl+Shift+C | Turn click-through on / off |

With click-through on, the mouse passes through the overlay so it does not get in the way of your game. The overlay
cannot be clicked at that point, so turn it off again with Ctrl+Shift+C or from the tray menu (right-click the icon).

### Settings

Settings are grouped into **Aplikasi** (appearance, comments, window), **Siaran** (OBS overlay, phone monitor), and
**Sistem** (connection, performance, updates, diagnostics). On a low-end PC, turn on *Performa > Hemat memori* to disable
animations and profile pictures everywhere at once.

Position, size, and all settings are saved automatically.

## OBS overlay (show comments to your viewers)

The app window itself is not transparent and contains buttons and settings, so it is not suitable for capturing into a
stream. Instead the app provides a separate overlay page for an OBS **Browser Source**: transparent background, comment
list only, no buttons.

1. Open *Pengaturan > Overlay OBS*, turn on **Aktifkan overlay**, then click **Salin alamat** (copy address).
2. In OBS: **Sources, Add, Browser**, paste the URL, and set the width and height (for example 500 x 700). OBS Browser
   Sources are transparent by default.
3. Connect your lives in the app as usual. Comments show up in OBS.

Shown: comments from every platform (including YouTube Super Chats, members, and gifts), TikTok gifts, and follow and share
notifications. Join notifications are not shown.

The look is set on the same page and changes in OBS immediately, without touching the URL: bubble style (dark, light, glass,
gradient, outline, neon, or none), color, opacity, maximum width, entry animation (pop, bounce, slide, rise, flip, fade, or
off) and its duration, side, text size, number of comments, auto-hide, and which items to show.

URLs from older versions with parameters (`size`, `lines`, `fade`, `tag`, `tagstyle`, `bg`, `align`, `badges`) still work, and
those parameters override the app settings. Remove them to control everything from the app.

Notes:
- The app must stay open on the same computer as OBS. If you close the app, the comments disappear from the stream.
- The server only accepts connections from this computer (`127.0.0.1`) and uses a random token in the URL. Do not show the
  URL on a screen you broadcast. The server does not run unless you tick the option.
- **All comments are shown as they are, with no filter.** Rude comments or spam will be visible to your viewers.
- Default port 38457; if it is in use the app tries the next ones (the URL in Settings is always the current one).
- After OBS reloads the source, the last few comments appear again (the app keeps the last 200 rows in memory).

## OBS dock

To read comments inside the OBS window, hidden from your viewers:

1. Open *Pengaturan > Dock OBS*, turn on **Aktifkan dock**, then click **Salin alamat dock** (copy dock address).
2. In OBS: **Docks, Custom Browser Docks**, enter any name, paste the address in the URL column, and click **Apply**.
3. Drag the new window to any side of OBS.

Hover a comment in the dock and click the pin icon to pin it in the app, the overlay, and the phone page. Open the app before
OBS; you can minimize it, but do not close it. The dock only opens on this computer and has its own code (default port 38468).

## Phone monitor

1. Connect the phone and the computer to the same WiFi.
2. Open *Pengaturan > Pantau lewat HP* and turn it on. If Windows shows a Firewall prompt, allow private networks.
3. Scan the QR code with the phone's camera.

The page is read-only, and only devices on the local network with the code in the address can open it. The connection is not
encrypted (HTTP), so use it on your home WiFi rather than public WiFi.

## Notes per platform

**TikTok**
- `tiktok-live-connector` is an unofficial library. It can stop working if TikTok changes its systems, and it can be
  rate limited. If that happens often, update it: `npm update tiktok-live-connector`.
- Optional: set a Euler Stream API key in Settings (or the `EULER_API_KEY` environment variable) to reduce rate limiting.
- TikTok's built-in emoji are sent as text codes such as `[laughcry]`. The app replaces them with the closest Unicode emoji
  (the original artwork only exists inside the TikTok app, so the look is not identical). Unknown codes are left as-is and
  listed in *Pengaturan > Diagnostik*. To add one, edit `src/shared/tiktokEmoji.ts` (one line per code).
  Creator emotes that come with an image are shown as images.
- TikTok does not send every comment to outside apps: some are held back by TikTok's own filters, especially in busy
  streams. This app cannot show those.
- TikTok "Total" is an estimate: unique viewers detected (joins, comments, likes, gifts) since Connect, at least as
  large as the peak viewer count.

**Twitch**
- Viewer count, profile photos, and follow notifications are not available: Twitch only provides them to a signed-in account.
- The app cannot tell whether a channel is live: its chat connects either way.

**Kick**
- Chat is read through the unofficial route kick.com itself uses, so it can stop working if Kick changes its systems.
- Some internet providers block kick.com. The app then cannot look up channels or viewer counts. If you know the channel's
  chatroom ID (a number), enter it instead of the channel name; comments can still be read.
- Follow notifications and profile photos are not available yet.

**YouTube**
- `youtubei.js` is also unofficial: no API key and no quota, but it can stop working if YouTube changes its systems.
  If that happens, update it: `npm update youtubei.js`.
- "Total" is YouTube's own total view count (`view_count`). It and the like count are re-fetched every 60 seconds,
  while current viewers update every few seconds. YouTube itself raises the total in chunks, so the number may
  look stuck for a while and then jump.
- YouTube Gifts (Jewels / Crystals) that reach the chat appear as a yellow card with the gift image and its amount. The gift animation over the video is not shown. This has only been tested with one kind of gift;
  if a gift does not show up, send the *Diagnostik YouTube* report (the "tipe item chat" section).
- Chat history from before you connected is not loaded. Streams with chat disabled, private streams, and
  members-only streams cannot be read.

**General**
- The overlay shows over windowed or borderless games. Exclusive fullscreen games usually cannot be overlaid.

## Troubleshooting

- **No TikTok numbers or comments:** open *Pengaturan > Diagnostik*. If "Data masuk dari TikTok" is 0, the
  connection is open but TikTok sends no data (usually rate limiting); set a Euler API key or wait a few minutes. If
  data arrives but comments do not show, click **Salin** under Laporan lengkap and attach it to your report.
- **YouTube numbers look wrong or empty:** open *Pengaturan > Diagnostik*, click **Buat laporan**, and attach the text when you
  report an issue. It lists the numeric fields YouTube actually sends.
- **App will not open (Windows):**
  1. Close every `Live Comment Overlay` and `electron` process in Task Manager and try again.
  2. Check the logs in `%APPDATA%\live-comment-overlay\`: `startup.log` (startup steps; if it does not exist the app
     never ran, possibly blocked by Windows) and `error.log` (caught errors).
  3. If another instance is already running, the app shows a message instead of quietly closing.

## Reporting problems

Open the **Issues** tab, click **New issue**, and choose *Laporan bug / Bug report*. The form asks for:
- the app version (see the installer file name or the Releases page) and your Windows version,
- what happened and how to reproduce it,
- the text from the **diagnostics** (Settings, **Buat laporan**) for number or comment problems,
- the contents of `startup.log` and `error.log` if the app will not open.

Do not paste API keys or personal data into a report.

## Run from source

Requires Node.js 20 or newer.

```bash
npm install
npm run dev         # development mode
npm run typecheck   # type check
```

## Build the installer yourself

On a Windows 10/11 (64-bit) PC:

```bash
npm install
npm run dist
```

The result is `dist/live-comment-overlay-setup-X.Y.Z.exe`. Portable build (no install): `npm run dist:portable`.
Node.js is only needed to build, not to run the app.

## Making a release (for maintainers)

Releases are built automatically by GitHub Actions (`.github/workflows/release.yml`):

1. Change `version` in `package.json` and commit.
2. Create and push a tag with the same version, for example `git tag v1.0.1` then `git push origin v1.0.1`.
3. The workflow builds the Windows installer and uploads it, with a SHA-256 checksum, to GitHub Releases.

A tag with a suffix (for example `v1.0.0-beta.1`, with the same `version` in `package.json`) is automatically marked as a
**Pre-release**, so it does not show up as a stable release. If the tag does not match the version in `package.json`, the build stops. Running the workflow manually
(*Run workflow*) only builds and stores the result as an artifact, without creating a release.

## Customizing the watermark and links

The "Product by" watermark, name, and links (TikTok, Discord, donations) live in a single file: `src/shared/links.ts`.
Replace the values with your own if you make your own version. Links that still contain `GANTI` will not open when clicked.
The watermark picture is `src/renderer/src/assets/avatar.png`.

## Disclaimer

This project is **not affiliated with, endorsed by, or sponsored by** TikTok (ByteDance), YouTube (Google), Twitch, or Kick. It uses
unofficial libraries to read live data, which may conflict with each platform's terms of service and can stop working at
any time. Use at your own risk. TikTok, YouTube, Twitch, and Kick names and trademarks belong to their respective owners.

## License

[MIT](LICENSE) © 2026 AS GAME
