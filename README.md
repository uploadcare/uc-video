<p align="center">
  <a href="https://uploadcare.com/?ref=uc-video">
    <picture>
      <source media="(prefers-color-scheme: light)" srcset="https://ucarecdn.com/27eed822-4a34-4347-b227-a89df2e7bf47/uploadcare-logo.svg">
      <source media="(prefers-color-scheme: dark)" srcset="https://ucarecdn.com/dfd6c07b-fd17-4559-8803-bc98f92b564b/uploadcare-logo-inverted.svg">
      <img width=250 alt="Uploadcare logo" src="https://ucarecdn.com/27eed822-4a34-4347-b227-a89df2e7bf47/uploadcare-logo.svg">
    </picture>
  </a>
</p>
<p align="center">
  <a href="https://uploadcare.com/cdn/video-cdn/?utm_source=npm&utm_medium=ucvideo&utm_campaign=video_cdn&utm_content=website_header">Website</a> •
  <a href="https://uploadcare.com/docs/adaptive-bitrate-streaming/?utm_source=npm&utm_medium=ucvideo&utm_campaign=video_cdn&utm_content=docs_header">Docs</a> •
  <a href="https://uploadcare.com/blog/?utm_source=npm&utm_medium=ucvideo&utm_campaign=video_cdn&utm_content=blog_header">Blog</a> •
  <a href="https://twitter.com/Uploadcare?ref=uc-video">Twitter</a>
</p>

# Uploadcare Video Player

[![NPM version][npm-img]][npm-url]
[![Build Status][badge-build]][build-url]
[![GitHub release][badge-release-img]][badge-release-url]
[![Uploadcare stack on StackShare][badge-stack-img]][badge-stack-url]

Speed up video releases with our plug-and-play player. It's a part of [Uploadcare Video CDN][uc-video-cdn-page-intro] solution, designed to enable native video streaming on your website or app

<img alt="Uploadcare Video Player examples" src="https://ucarecdn.com/28893843-8e78-4753-a1b2-b567e9f12479/img00045.png">

## Features

- A ready-to-use player for [Uploadcare Adaptive Bitrate Streaming][uc-abs], built on [Video.js 10][videojs] and [hls.js][hlsjs].
- Pass a file UUID and it plays: the player builds the ABS manifest URL, including the per-project `*.ucarecd.net` subdomain from your public key.
- Controls, a quality menu, captions, playback speed, picture-in-picture, AirPlay, fullscreen and keyboard shortcuts.
- Posters taken from a frame of the video, WebVTT and SRT subtitles, and player labels in 50+ languages.
- A Web Component, so it works in any framework or none.

## Quick Start

### From NPM

1. Install the package:

```bash
npm install @uploadcare/uc-video
```

2. Import the component once in your script:

```js
import "@uploadcare/uc-video";
```

The player styles itself, so there is no separate CSS file to import. The 0.x import `@uploadcare/uc-video/style` still works and does nothing.

3. Add the component to your markup:

```html
<uc-video uuid="UUID_FILE_FROM_UPLOADCARE" pub-key="YOUR_PUBLIC_KEY"></uc-video>
```

### From CDN

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@uploadcare/uc-video/dist/uc-video.js"></script>

<uc-video uuid="UUID_FILE_FROM_UPLOADCARE" pub-key="YOUR_PUBLIC_KEY"></uc-video>
```

## What the player downloads

Nothing, until it's needed:

- With `loading="lazy"` (the default), a player below the fold makes no requests until the viewer scrolls near it.
- Then, with `preload="metadata"` (the default), it loads the manifest and the first segment of one rendition. The rest of the video loads only after the viewer presses play.
- A `poster-offset` frame is taken after the player has read the manifest. The capture reuses the cached playlists and the player's rendition, and loads one video segment.

## Choosing what to play

The player picks the first match from this list:

| Attributes | Plays |
| --- | --- |
| `src` | That URL as is: a signed ABS URL, a custom path, or any HLS or MP4 URL |
| `uuid` + `cdn-cname` | `{cdn-cname}/{uuid}/adaptive_video/` |
| `uuid` + `pub-key` | `https://{prefix}.ucarecd.net/{uuid}/adaptive_video/`, with the prefix derived from the public key |
| `uuid` | `https://ucarecdn.com/{uuid}/adaptive_video/`, with a console warning |

Projects created after September 4, 2025 deliver from a personal `*.ucarecd.net` subdomain, so set `pub-key` or `cdn-cname` for them. Only older projects work with the `ucarecdn.com` fallback. See [CDN and proxy domains][uc-cdn-domains].

For [signed URLs][uc-signed-urls], sign the whole stream with a wildcard ACL such as `acl=/{uuid}/adaptive_video/*` and pass the result as `src`. Uploadcare adds the token to every playlist and segment URL.

## Attributes

Every attribute has a matching camelCase property, for example `pub-key` and `el.pubKey`. Boolean attributes accept `"false"`: `show-logo="false"` turns the logo off. The lowercase 0.x spellings, such as `cdncname` and `showlogo`, still work.

| Attribute | Default | Description |
| --- | --- | --- |
| `uuid` | | Uploadcare file UUID |
| `pub-key` | | Project public key, used to derive the `*.ucarecd.net` subdomain |
| `cdn-cname` | | CDN base URL, such as `https://abc1234567.ucarecd.net` or your custom CNAME. Overrides `pub-key` |
| `src` | | Manifest URL. Overrides everything above |
| `poster` | | Poster image URL. Without it, a frame from the video becomes the poster |
| `poster-offset` | `0` | Time of the poster frame, in seconds or as `m:ss` or `h:mm:ss`. For example, `poster-offset="1:30"` is 90 seconds. At `0` the video shows its own first frame |
| `show-logo` | `true` | Shows the Uploadcare mark in the corner |
| `skin` | `default` | Player design: `default`, `neutral`, `compat`, `scaffold`, or the tag name of your own skin. See [Skins](#skins) |
| `codec` | `auto` | For files encoded in both H.264 and H.265: `auto`, `h264` or `h265`. See [H.264 and H.265](#h264-and-h265) |
| `controls` | `true` | Shows the player controls. `controls="false"` renders the bare video |
| `autoplay` | `false` | `muted` starts muted. `any` tries with sound and retries muted if the browser blocks it. `play` or a bare `autoplay` tries with sound only |
| `muted`, `loop`, `playsinline` | `false` | Same as on `<video>` |
| `preload` | `metadata` | `metadata` loads the manifest and one segment, enough for the duration and first frame. `auto` buffers ahead before play. `none` loads nothing and skips the poster frame |
| `loading` | `lazy` | `lazy` waits until the player is within 200px of the viewport. `eager` loads right away. Calling `play()` always loads |
| `crossorigin` | `anonymous` | `anonymous` or `use-credentials`. Needed for the poster frame and for subtitles from another origin |
| `controlslist` | `nodownload` | Same as on `<video>` |
| `disablepictureinpicture`, `disableremoteplayback` | `false` | Same as on `<video>` |
| `width`, `height` | | Player size. Numbers are pixels, other values are used as CSS. Without them the player is as wide as its container, at 16:9 |
| `lang` | page language | Language of the player labels, such as `de` or `ja` |

## JavaScript API

```js
const player = document.querySelector("uc-video");

player.addEventListener("loadedmetadata", () => console.log(player.duration));
player.addEventListener("qualitychange", (event) => console.log(event.detail.rendition.height));

await player.play();
player.currentTime = 30;
```

**Properties:** `currentTime`, `volume` and `muted` can be read and set. `duration` and `paused` are read-only. All attributes above are also properties.

**Methods:** `play()` returns a promise, like `HTMLMediaElement.play()`. `pause()`.

**Events,** dispatched on `<uc-video>`:

- The media events `play`, `pause`, `playing`, `ended`, `timeupdate`, `seeking`, `seeked`, `loadedmetadata`, `volumechange`, `ratechange` and `error`. For `error`, `event.detail.error` holds the `MediaError`.
- `qualitychange` when the playing rendition changes. `event.detail.rendition` holds `{ id, width, height, bitrate, codec }`.
- `uuidchange` when a new `uuid` starts playing. `event.detail.uuid` holds it.
- `fullscreenchange`, with `event.detail.isFullscreen`.

**Escape hatches:**

- `player.media` is the inner [`<hlsjs-video>`][vjs-hlsjs-video] element. It gives you every media property and the hls.js instance as `player.media.engine`.
- `player.store` is the [Video.js player store][vjs-store]. It holds all player state and actions, such as `store.videoRenditionList` and `store.selectVideoRendition(id)`, and has `store.subscribe()`.

## Subtitles

Add `<track>` elements inside `<uc-video>`, as you would with `<video>`:

```html
<uc-video uuid="UUID_FILE_FROM_UPLOADCARE" pub-key="YOUR_PUBLIC_KEY">
  <track kind="subtitles" src="https://ucarecdn.com/UUID_SUBTITLES_FILE/" srclang="en" label="English" default />
  <track kind="subtitles" src="/subtitles/de.srt" srclang="de" label="Deutsch" />
</uc-video>
```

Or set them from JavaScript with the `tracks` property:

```js
player.tracks = [
  { kind: "subtitles", src: "/subtitles/en.vtt", srclang: "en", label: "English", default: true },
];
```

- WebVTT and SRT both work. The format is read from the file contents, so URLs without an extension, like Uploadcare CDN URLs, are fine.
- The captions menu lists `<track>` children first, then `tracks`. It updates when you add, remove or edit `<track>` children, or assign a new array to `tracks`. The viewer's chosen language stays selected while it's still in the list.
- Tracks aren't tied to the video. They stay when `uuid` changes, so update them together.
- Subtitle files are fetched with `fetch()`, so files on another origin need CORS headers. Uploadcare CDN sends them. With `crossorigin="use-credentials"`, cookies are sent and the server must answer with an explicit origin instead of `*`.
- Style the text with `::cue` through the `subtitles` part: `uc-video::part(subtitles)::cue { color: yellow; }`.

## Skins

Pick one of the four [Video.js skins][vjs-skins] with the `skin` attribute. You can change it at any time; playback carries on.

| `skin` | Look |
| --- | --- |
| `default` | Modern, frosted controls |
| `neutral` | Same controls, lighter design, closer to a classic control bar |
| `compat` | Plain surfaces and basic controls, built for wider browser support |
| `scaffold` | Minimal styling with no transitions, meant to be restyled |

Only the default skin is in the main bundle. The others load on first use, about 12–16 KB gzipped each.

```html
<uc-video uuid="UUID_FILE_FROM_UPLOADCARE" pub-key="YOUR_PUBLIC_KEY" skin="neutral"></uc-video>
```

For full control, add a skin's source to your project with the [Video.js registry][vjs-customize-skins], register it under your own tag name, and pass that name:

```js
customElements.define("my-skin", MySkinElement);
```

```html
<uc-video uuid="UUID_FILE_FROM_UPLOADCARE" skin="my-skin"></uc-video>
```

The Uploadcare logo is placed inside the skin. Move it with the `logo` part if it overlaps your controls: `uc-video::part(logo) { top: auto; bottom: 4rem; }`.

## H.264 and H.265

When a project's ABS profile encodes both codecs, the manifest lists every resolution twice. `<uc-video>` picks one codec per viewer, so the quality menu shows each resolution once:

- **`auto` (default):** H.265 when the device decodes it in hardware (`navigator.mediaCapabilities` reports it smooth and power-efficient), otherwise H.264. H.265 files are smaller at the same quality, but software decoding drops frames and drains batteries.
- **`h264` or `h265`:** forces that codec wherever it can play.

A resolution that exists in only one codec, such as an H.265-only 4K rung, stays in the menu when the device can play it. Auto quality stays within the codec playback started with, so reaching that rung from an H.264 start takes a manual pick. Changing `codec` reloads the stream from the start.

## Theming

The player uses the Video.js skin's CSS variables. Set them on `<uc-video>`:

```css
uc-video {
  --media-accent-color: #3771ff;
  --media-border-radius: 0;
  --media-font-family: Inter, sans-serif;
}
```

The full list is `--media-accent-color`, `--media-accent-text-color`, `--media-border-color`, `--media-border-radius`, `--media-font-family`, `--media-object-fit`, `--media-object-position` and `--media-scale-unit`. See [Customize skins][vjs-customize-skins].

## Framework support

Uploadcare Video Player is a [Web Component][mdn-web-components], so it works in any environment without adapters.

Check our latest [video tutorial][uc-video-tutorial] on integrating Video CDN, and subscribe to our channel for more.

## Browser support

Chrome and Edge 111+, Firefox 121+, and Safari 16.4+ on macOS and iOS.

## Migrating from 0.x

See [MIGRATION.md](./MIGRATION.md).

## Security issues

If you think you ran into something in Uploadcare libraries that might have
security implications, please hit us up at
[bugbounty@uploadcare.com][uc-email-bounty] or Hackerone.

We'll contact you personally in a short time to fix an issue through co-op and
prior to any public disclosure.

## Feedback

Issues and PRs are welcome. You can provide your feedback or drop us a support
request at [hello@uploadcare.com][uc-email-hello].

[uc-email-bounty]: mailto:bugbounty@uploadcare.com
[uc-email-hello]: mailto:hello@uploadcare.com
[github-releases]: https://github.com/uploadcare/uc-video/releases
[github-branch-release]: https://github.com/uploadcare/uc-video/tree/release
[github-contributors]: https://github.com/uploadcare/uc-video/graphs/contributors
[badge-stack-img]: https://img.shields.io/badge/tech-stack-0690fa.svg?style=flat
[badge-stack-url]: https://stackshare.io/uploadcare/stacks/
[badge-release-img]: https://img.shields.io/github/release/uploadcare/uc-video.svg
[badge-release-url]: https://github.com/uploadcare/uc-video/releases
[npm-img]: http://img.shields.io/npm/v/@uploadcare/uc-video.svg
[npm-url]: https://www.npmjs.com/package/@uploadcare/uc-video
[badge-build]: https://github.com/uploadcare/uc-video/actions/workflows/checks.yml/badge.svg
[build-url]: https://github.com/uploadcare/uc-video/actions/workflows/checks.yml
[uc-video-tutorial]: https://www.youtube.com/watch?v=EE68Qgmb5fo
[uc-video-cdn-page-intro]: https://uploadcare.com/cdn/video-cdn/?utm_source=npm&utm_medium=ucvideo&utm_campaign=video_cdn&utm_content=intro
[uc-video-cdn-page-features]: https://uploadcare.com/cdn/video-cdn/?utm_source=npm&utm_medium=ucvideo&utm_campaign=video_cdn&utm_content=features
[mdn-web-components]: https://developer.mozilla.org/en-US/docs/Web/API/Web_components
[uc-abs]: https://uploadcare.com/docs/adaptive-bitrate-streaming/
[uc-cdn-domains]: https://uploadcare.com/docs/delivery/cdn/
[uc-signed-urls]: https://uploadcare.com/docs/security/secure-delivery/
[videojs]: https://videojs.org
[hlsjs]: https://github.com/video-dev/hls.js
[vjs-hlsjs-video]: https://videojs.org/docs/framework/html/reference/components/hlsjs-video
[vjs-store]: https://videojs.org/docs/framework/html/reference/api/player-store
[vjs-skins]: https://videojs.org/docs/framework/html/guides/skins
[vjs-customize-skins]: https://videojs.org/docs/framework/html/guides/customize-skins
