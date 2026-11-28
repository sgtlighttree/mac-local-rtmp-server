# Local RTMP Server for macOS

A menubar RTMP server for current macOS on Apple Silicon. Point a phone, camera app, OBS or ffmpeg at it, then pull the feed into other apps on the same Mac.

This is a maintained fork of [sallar/mac-local-rtmp-server](https://github.com/sallar/mac-local-rtmp-server), which is archived. The streaming engine is [node-media-server](https://github.com/illuspas/Node-Media-Server).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/panel-dark.png">
  <img src="docs/panel-light.png" width="400" alt="The menubar panel: publish address and key, and two live streams with copyable Browser, HLS and RTMP URLs">
</picture>

## What changed from the original

- **Runs on current macOS.** Electron 5 → 45, built for arm64 only (Apple Silicon).
- **Shows your LAN address.** The panel shows `rtmp://<your Mac's IP>/live`, not `127.0.0.1`, since sending from another device is the usual case. There is also a one-field **Full URL** for apps like DJI Mimo.
- **Stable stream key** that survives relaunches, so a phone's saved URL keeps working.
- **Browser input URL.** Every live stream gets a `player.html` link: a muted, full-window HLS player you can paste into anything that embeds a web page (a switcher's browser input, for example). There is also the raw HLS `.m3u8` URL.
- **Stable HTTP port.** The app tries 8000 first, then 8001, 8002 and 8080, then a random port.
- **New panel.** Native popover look, dark mode, auto-fit height, one card per stream (codec, size, fps, audio, traffic), copy buttons with a confirmation tick.
- **Finds Homebrew ffmpeg** at `/opt/homebrew/bin` (Apple Silicon), `/usr/local/bin` or MacPorts. Without ffmpeg, RTMP still works and HLS is turned off.
- **Fixes:** media files go in `~/Library/Application Support/Local RTMP Server/media`, not the read-only app folder. Stream names are escaped in the panel. `npm run dist` no longer tries to publish a release.

## Install

1. Install ffmpeg for HLS and the browser player: `brew install ffmpeg`.
2. Build it (see below), or download a build from this repo's Releases if there is one.
3. Builds are not notarized. The first time, right-click the app → **Open**.
4. When a device on your network first connects, macOS asks to allow incoming connections. Click **Allow**.

## Use

**From a phone or another computer:** copy the **Full URL** from the panel, for example `rtmp://192.168.1.10/live/954790cc`. The device must be on the same network as the Mac. Apps with separate fields take **Server** and **Key**.

**From the same Mac** (OBS, ffmpeg): `rtmp://127.0.0.1/live/<any-key>` works too.

```sh
# Test stream
ffmpeg -re -f lavfi -i testsrc=size=1280x720:rate=30 -f lavfi -i sine \
  -c:v libx264 -c:a aac -f flv rtmp://127.0.0.1/live/test
```

**Into another app:** each live stream card has three copyable URLs.

| Row | URL | Use it for |
|---|---|---|
| Browser | `http://localhost:8000/player.html?stream=live/<key>` | Apps with a web page or browser source input |
| HLS | `http://localhost:8000/live/<key>/index.m3u8` | Players that read HLS (Safari, VLC, AVPlayer) |
| RTMP | `rtmp://<LAN IP>/live/<key>` | Pulling the original stream (OBS media source, VLC, ffmpeg) |

### Latency

RTMP playback is close to live. HLS (and so the browser player) runs about **6–10 s** behind: 2-second segments, 3 per playlist. Use it for confidence monitors, not for anything you cut to live.

## Build

Needs Node 20+ and Xcode Command Line Tools.

```sh
npm install
npm start        # run from source
npm run dist     # dist/*.dmg and *.zip (arm64)
```

Signing: `build.mac.identity` in `package.json` names a code-signing identity from your keychain. A self-signed certificate works and keeps the same identity across rebuilds, so the firewall's "Allow" choice and other privacy grants survive updates. Set it to `"-"` for ad-hoc signing, which works but makes macOS treat every build as a new app.

`scripts/snapshot.js` renders the panel offscreen to a PNG, for checking layout without a live stream:

```sh
./node_modules/.bin/electron scripts/snapshot.js mock out.png dark
```

## Known issues

- node-media-server 2.7.4 can report a frame height a few pixels short (1080 shows as 1072). That's how its parser reads the stream, not a problem with the stream.
- node-media-server is pinned to 2.x. Version 4 is a rewrite with a different API.

## License

[MIT](LICENSE). Original app by Sallar Kaboli, design by [Arash](https://twitter.com/_arashasghari).
