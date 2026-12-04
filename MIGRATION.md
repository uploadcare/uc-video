# Migrating from 0.x to 1.0

1.0 rebuilds `<uc-video>` on [Video.js 10](https://videojs.org) and [hls.js](https://github.com/video-dev/hls.js) instead of Video.js 8. The HTML attributes stay the same, so a page that only sets attributes usually needs no changes. What changed is the JavaScript API, the default loading behaviour, the cover and the browser floor.

## Quick checklist

1. Update the package: `npm install @uploadcare/uc-video@^1`.
   Video.js 10 is now a peer dependency. npm 7+ and pnpm 8+ install it for you; with Yarn, or with npm's `legacy-peer-deps`, add it yourself. See [Video.js 10 is a peer dependency](#videojs-10-is-a-peer-dependency).
2. If you installed `video.js` only for uc-video, uninstall it. 1.0 doesn't use it.
3. Remove `import "@uploadcare/uc-video/style"` and any `<link>` to the uc-video stylesheet. The player styles itself. The import still resolves to an empty file, so leaving it in does no harm.
4. Add `pubkey="YOUR_PUBLIC_KEY"` to every player, unless you already set `cdn-cname`.
5. Search your code for `.player`, `.on(`, `.off(`, `.ready(`, `isReady` and `destroy(` on `<uc-video>` elements, and rewrite them as shown in [JavaScript API](#javascript-api).
6. Search your markup and code for Video.js 8 options such as `fluid`, `fill`, `aspectRatio`, `playbackRates` and `language`. See [Video.js 8 options](#videojs-8-options).
7. Check your layout. The player now keeps a 16:9 aspect ratio by default. See [Size](#size).
8. Check your browser support matrix against [Browser support](#browser-support).

## No changes needed

- `uuid`, `cdn-cname`, `poster-offset` and `show-logo`, including the lowercase spellings `cdncname`, `posteroffset` and `showlogo`.
- The standard media attributes: `autoplay`, `controls`, `loop`, `muted`, `playsinline`, `poster`, `preload`, `crossorigin`, `controlslist`, `disablepictureinpicture`, `disableremoteplayback`, `width` and `height`.
- `autoplay` still accepts `muted`, `play` and `any`.
- Boolean attributes still accept `"false"`: `show-logo="false"` turns the logo off.
- Every attribute still has a matching camelCase property, such as `el.posterOffset`.
- The tag name `<uc-video>` and the `UCVideo` class export.
- The CDN URL `https://cdn.jsdelivr.net/npm/@uploadcare/uc-video/dist/uc-video.js`.

## New in 1.0

| Attribute | What it does |
| --- | --- |
| `pubkey` | Your project's public key. The player derives your `*.ucarecd.net` CDN subdomain from it |
| `src` | Plays any manifest URL, such as a signed URL. Takes priority over `uuid` |
| `skin` | `default`, `neutral`, `compat`, `scaffold`, or the tag name of your own skin |
| `codec` | For files encoded in both H.264 and H.265, the player picks one codec per device so each resolution is listed once. Force a codec with `h264` or `h265` |
| `loading` | `lazy` (default) or `eager`. See [Less is downloaded up front](#less-is-downloaded-up-front) |
| `lang` | Language of the player labels. Defaults to the page language. Over 50 languages are included |
| `no-cover` | Turns off the generated cover |
| `auto-tracks` | `none` stops the player adding the subtitles and storyboards Uploadcare has for the file |

Also new:

- **Subtitles and captions.** Add `<track>` children or set the `tracks` property. WebVTT and SRT both work. Style the text with `uc-video::part(subtitles)::cue`.
- **Storyboard previews** on the time slider, from a `metadata` track labelled `thumbnails`.
- **A media API on the element:** `play()`, `pause()`, `currentTime`, `duration`, `paused`, `muted` and `volume`.
- **Standard DOM events on the element**, plus `qualitychange` and `fullscreenchange`.
- **Theming** with the `--media-*` CSS variables, and a `logo` part to move the Uploadcare mark.
- **AirPlay and keyboard shortcuts.**

The [README](./README.md) documents each of these.

## Breaking changes

### Set `pubkey` or `cdn-cname`

0.x played every `uuid` from `https://ucarecdn.com` unless you set `cdn-cname`. Projects created after September 4, 2025 deliver from a personal `*.ucarecd.net` subdomain instead. 1.0 derives that subdomain from your public key:

```html
<!-- 0.x -->
<uc-video uuid="UUID"></uc-video>

<!-- 1.0 -->
<uc-video uuid="UUID" pubkey="YOUR_PUBLIC_KEY"></uc-video>
```

Without `pubkey` or `cdn-cname`, 1.0 still falls back to `ucarecdn.com` and logs a console warning. If you already set `cdn-cname`, nothing changes.

### JavaScript API

#### `.player` is gone

0.x exposed the Video.js 8 player as `el.player`. In 1.0, use the element itself, or the two escape hatches `el.media` and `el.store`:

| 0.x | 1.0 |
| --- | --- |
| `el.player.play()`, `el.player.pause()` | `el.play()`, `el.pause()` |
| `el.player.currentTime()`, `el.player.currentTime(30)` | `el.currentTime`, `el.currentTime = 30` |
| `el.player.duration()`, `el.player.paused()` | `el.duration`, `el.paused` |
| `el.player.volume(0.5)`, `el.player.muted(true)` | `el.volume = 0.5`, `el.muted = true` |
| `el.player.src(...)` | `el.src = url`, or `el.uuid = uuid` |
| `el.player.poster(url)` | `el.poster = url` |
| `el.player.qualityLevels()` | `el.store.videoRenditionList`, `el.store.selectVideoRendition(id)` |
| `el.player.textTracks()` | `el.store.textTrackList`, or `el.media.textTracks` |
| `el.player.tech().vhs` | `el.media.engine` (the hls.js instance) |
| `el.player.dispose()`, `el.destroy()` | Remove the element from the page. The player tears itself down |

`el.media` is the inner [`<hlsjs-video>`](https://videojs.org/docs/framework/html/reference/components/hlsjs-video) element and has every `HTMLMediaElement` property. `el.store` is the [Video.js 10 player store](https://videojs.org/docs/framework/html/reference/api/player-store), with all player state, actions and `subscribe()`. Both are `null` until the element is connected to the page.

#### `on()`, `off()`, `ready()` and `isReady` are gone

Use `addEventListener()` and `removeEventListener()` on `<uc-video>`:

```js
// 0.x
el.on("play", onPlay);
el.off("play", onPlay);
el.ready(() => el.player.play());
await el.ready();

// 1.0
el.addEventListener("play", onPlay);
el.removeEventListener("play", onPlay);
el.addEventListener("loadedmetadata", () => el.play(), { once: true });
```

You often don't need to wait at all: `el.play()` before the video loads waits for the media, like `<video>` does, and returns a promise.

`<uc-video>` dispatches these events:

- `play`, `pause`, `playing`, `ended`, `timeupdate`, `seeking`, `seeked`, `loadedmetadata`, `volumechange`, `ratechange` and `error`. For `error`, `event.detail.error` holds the `MediaError`.
- `qualitychange`, with `event.detail.rendition`.
- `fullscreenchange`, with `event.detail.isFullscreen`.
- `uuidchange`, with `event.detail.uuid`.

For any other media event, such as `canplay` or `progress`, listen on `el.media`. Video.js-only events such as `ready`, `useractive` and `userinactive` have no replacement.

#### `VideoComponent` is no longer exported

Import `UCVideo` instead. The package also exports the TypeScript types `UCVideoOptions`, `MediaTrack`, `Skin` and others.

#### Shadow DOM internals changed

If your code reached into `el.shadowRoot` for `.video-js` or `.vjs-*` elements, those elements no longer exist. Use the public API above, the `--media-*` CSS variables, or the `logo`, `video` and `subtitles` parts.

### Video.js 8 options

0.x passed any [Video.js 8 option](https://videojs.com/guides/options/) through as an attribute or property, such as `fluid`, `fill`, `aspectRatio`, `playbackRates`, `breakpoints`, `inactivityTimeout`, `language`, `languages`, `techOrder` and `html5`. 1.0 ignores them.

| 0.x | 1.0 |
| --- | --- |
| `fluid`, `fill`, `aspectRatio` | Size the player with CSS, or with `width` and `height`. See [Size](#size) |
| `language`, `languages` | `lang` |
| `playbackRates` | The speed menu offers a fixed set of rates |
| `html5`, `techOrder` | Configure hls.js through `el.media.engine` |
| `inactivityTimeout`, `breakpoints`, and the rest | No replacement |

### Video.js 10 is a peer dependency

0.x bundled Video.js 8. 1.0 expects `@videojs/html` and `@videojs/hlsjs-video` 10.x next to it, so a page that also uses Video.js 10 loads one copy, and your package manager warns about conflicting versions.

- npm 7+ and pnpm 8+ install the peers automatically.
- With Yarn, or with `legacy-peer-deps`, install them yourself:

  ```bash
  yarn add @uploadcare/uc-video @videojs/html@^10 @videojs/hlsjs-video@^10
  ```

- The CDN build, `dist/uc-video.js`, still includes everything. Nothing to install.
- `require('@uploadcare/uc-video')` still loads the self-contained UMD build.

### Size

In 0.x the player filled its host element, and the host had no size of its own. In 1.0 the host is `display: block` with `aspect-ratio: 16 / 9`, so it is as wide as its container and 16:9 tall.

- Setting both `width` and `height`, as attributes or in CSS, overrides the aspect ratio, as before.
- To give the element a height from its container instead, set `uc-video { aspect-ratio: auto; height: 100%; }`.

### Less is downloaded up front

- `preload` defaults to `metadata`, not `auto`. An idle player loads the manifest and one segment instead of buffering ahead. Set `preload="auto"` for the 0.x behaviour.
- The new `loading` attribute defaults to `lazy`: a player below the fold loads nothing until it is within 200px of the viewport. Set `loading="eager"` to load right away. Calling `play()` always loads.

If you autoplay a player below the fold, or measure `loadedmetadata` timing, check that these defaults suit you.

### Covers

0.x made the cover by seeking the video to `poster-offset` in the browser and capturing that frame. 1.0 gets the frame from the Uploadcare CDN with the [videoframe transformation](https://uploadcare.com/docs/transformations/videoframe/):

- The player downloads no video to show the cover, so a cover now also shows with `preload="none"` and with `autoplay`.
- Without `poster-offset`, the cover is the first frame.
- `poster-offset` also accepts `90s` and a share of the duration, like `25%`.
- An invalid `poster-offset` logs a warning and shows the first frame. 0.x threw an error.
- `no-cover` turns the generated cover off. A `poster` URL still shows.
- A player with only `src` and no `uuid` shows no generated cover. Set `poster` for one.

### `crossorigin` defaults to `anonymous`

0.x left `crossorigin` unset. 1.0 defaults to `anonymous`, because subtitles and storyboards from another origin need it. The Uploadcare CDN sends the right CORS headers. If you play your own `src` from another server, that server must send `Access-Control-Allow-Origin`, which hls.js already required.


### Browser support

1.0 needs Chrome and Edge 111+, Firefox 121+, and Safari 16.4+ on macOS and iOS. Older browsers are no longer supported.

## Getting help

If something in this guide doesn't match what you see, [open an issue](https://github.com/uploadcare/uc-video/issues) or write to [hello@uploadcare.com](mailto:hello@uploadcare.com).
