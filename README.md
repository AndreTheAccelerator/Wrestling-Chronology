# Wrestling Chronology — PC edition

A personal, local browser edition of [Wrestling Chronology](https://github.com/deklol/Wrestling-Chronology). It reads the same catalogue of public recordings and plays them in broadcast order, with a desktop-sized interface instead of a TV remote.

![Year browser](docs/screenshot-year.png)

This is a fan-made front end for personal use. It does not host or upload any video: every stream is linked from Internet Archive, YouTube, Dailymotion or OK.ru.

## Start it

Double-click **`Start Wrestling Chronology.bat`** (a console window stays open; close it to stop), or **`Wrestling Chronology.vbs`** for a hidden window.

The app opens at **http://127.0.0.1:8777** in your default browser. To stop a hidden instance, use **Settings → Quit app**.

Optional: run **`Create Desktop Shortcut.bat`** once to put a branded shortcut on your desktop.

Requires [Node.js](https://nodejs.org/) 18 or newer. No npm packages, no build step, no Android SDK.

## What it does

- **Everything in the upstream catalogue** — 9,637 WWF/WWE recordings, including the WWF/WWE Superstars shelf (1984–2001 and 2009–2016) sourced from Internet Archive, plus WCW, ECW, TNA, AEW, ROH, NJPW and NXT, from 1983 to today.
- **Year → month → show browsing** with counts, filters, extras toggle (pre-1997 WCW), unwatched-only mode and per-year search.
- **Chronological autoplay** with a countdown, queue sidebar, previous/next and resume where you stopped. The ←/→ skip step is configurable (5/10/15/30 seconds).
- **Direct Internet Archive playback** in a custom HTML5 player: seek, speed, volume, fullscreen, picture modes, multi-part recordings.
- **Picture modes** for old 4:3 material: *Fit*, *Crop sides (4:3)* to remove baked-in pillarboxing, and *Stretch*. The crop mode is especially useful on a 4:3 monitor.
- **Downloads** — Archive files are served through a local proxy with a proper filename. Non-Archive sources (YouTube, OK.ru, Dailymotion) can be downloaded with `yt-dlp` when it is installed and on PATH.
- **Embedded playback** for YouTube, OK.ru and Dailymotion sources; the app lists every mirror so a dead source can be skipped.
- **Favorites** — heart any episode card, row or watch page; the Favorites tab lists them newest-first with a count and total runtime.
- **Local watch history** (resume positions, watched marks, hours viewed) stored in `data/state.json`.
- **Global search** with Ctrl+K, plus a Shuffle button for a random recording.
- **Source updates** — Settings → *Check for source updates* pulls revised catalogue JSON from the upstream repository (metadata only, never video) while keeping locally added episodes such as Superstars.

## Keyboard

| Key | Action |
| --- | --- |
| `Ctrl` + `K` or `/` | Search |
| `Space` | Play / pause |
| `←` / `→` | Skip back / forward by the step set in Settings (default 10s) |
| `F` | Fullscreen |
| `M` | Mute |
| `N` / `P` | Next / previous episode |
| `S` | Cycle picture mode |
| `Esc` | Close overlay |

## Notes on sources

- **Internet Archive** is the default and the most reliable source. Most of the WWF/WWE library is hosted there.
- **YouTube** embeds can be blocked by region (including much of Russia) or by the uploader. If you use a VPN, make sure the browser itself is routed through it. The app falls back to any other source on the episode. If the embed is blocked, the **Download** button can still fetch the video through `yt-dlp`.
- **Downloads:** Archive downloads are checked against the item's public metadata before the button is enabled. Multi-part Archive recordings are not offered as a single download; use *Open original* to fetch the parts. Non-Archive downloads use `yt-dlp`; YouTube currently yields a combined 360p MP4 through the Android client, while other sites usually expose their best combined format. Install `yt-dlp` and put it on `PATH` to use that path.
- **OK.ru / Dailymotion** are embedded players, so exact progress is not tracked for those. Use *Mark as watched* to record them.
- Some Internet Archive files are `.mkv`. Chrome/Edge can play many of them, but not all. When a file fails, pick another mirror or use *Open original*.
- **4:3 displays:** *Crop sides (4:3)* sets the player to a 4:3 frame and uses `object-fit: cover`, which removes the black side bars from pillarboxed 4:3 shows. It is also available from the picture-mode button in the player. On a 16:9 monitor it will intentionally crop the sides; *Fit* is the normal mode.
- Availability changes over time. *Check for source updates* refreshes the catalogue without reinstalling anything.

## Files

```
server.js                  local server (Node, zero dependencies)
public/                    UI
data/catalogue/*.json      local copy of the upstream catalogue
data/state.json            watch history and preferences (created at runtime)
Start Wrestling Chronology.bat
Wrestling Chronology.vbs
Create Desktop Shortcut.bat
```

`PORT=9000 node server.js` uses a different port.

## Copying or sharing

The folder is portable: you can move or copy it anywhere and run the same launchers. They resolve paths relative to their own location, and there is nothing to install beyond Node.js 18+.

Before sending a copy to someone, delete **`data/state.json`** — it contains your resume positions, settings and favorites. The app recreates it on first launch. No video files are bundled; the app only links to public recordings. If you move the folder after creating a desktop shortcut, run **`Create Desktop Shortcut.bat`** again so the shortcut points at the new location.

## Credits and licence

Catalogue, artwork and the original Android app: [deklol/Wrestling-Chronology](https://github.com/deklol/Wrestling-Chronology), GPL-3.0. This PC front end is a derivative work under the same licence; see `LICENSE`. Third-party notices are in `THIRD_PARTY_NOTICES.md`.

Video remains the property of its uploaders and rights holders. Takedown requests belong with the platform hosting the file.
