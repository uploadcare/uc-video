# Migrating from 0.x to 1.0

1.0 rebuilds `<uc-video>` on [Video.js 10](https://videojs.org) and [hls.js](https://github.com/video-dev/hls.js) instead of Video.js 8. The HTML attributes stay the same, so most pages need no changes. What changed is the JavaScript API and the browser floor.

## No changes needed

- `uuid`, `cdn-cname`, `poster-offset` and `show-logo` work as before, including the lowercase spellings (`cdncname`, `posteroffset`, `showlogo`).
- The standard media attributes work as before: `autoplay`, `controls`, `loop`, `muted`, `playsinline`, `poster`, `crossorigin`, `controlslist`, `disablepictureinpicture`, `disableremoteplayback`, `width` and `height`.
- `autoplay` still accepts `muted`, `play` and `any`.
- Subtitles from `<track>` children and the `tracks` property work as before, SRT included.
- `import "@uploadcare/uc-video/style"` still resolves. The file is now empty because the player styles itself, so you can delete the import.

## New

- **`pub-key`:** set your project's public key and the player derives its `*.ucarecd.net` subdomain. Projects created after September 4, 2025 need this or `cdn-cname`. Without either, the player falls back to `ucarecdn.com` and logs a warning.
- **`src`:** plays any manifest URL, such as a signed URL. It takes priority over `uuid`.
- **`skin`:** choose between the `default`, `neutral`, `compat` and `scaffold` skins, or pass your own skin's tag name.
- **`codec`:** for files encoded in both H.264 and H.265, the player picks one codec per device so the quality menu lists each resolution once. Override with `codec="h264"` or `codec="h265"`.
- **`loading`:** `lazy` by default. See "Less is downloaded up front" below.
- **`lang`:** sets the language of the player labels. By default the player follows the page language.
- **Media API on the element:** `play()`, `pause()`, `currentTime`, `duration`, `paused`, `muted` and `volume`.
- **Events on the element:** media events, plus `qualitychange` and `fullscreenchange`.
- **Theming:** use the `--media-*` CSS variables. See the README.

## Breaking changes

### Video.js 8 options are gone

0.x passed any [Video.js 8 option](https://videojs.com/guides/options/) through as an attribute or property: `fluid`, `fill`, `aspectRatio`, `playbackRates`, `breakpoints`, `inactivityTimeout`, `language`, `languages`, `techOrder`, `html5` and others. 1.0 ignores them.

| 0.x | 1.0 |
| --- | --- |
| `fluid`, `fill`, `aspectRatio` | The player fills its container's width at 16:9 by default. Size it with CSS, or with `width` and `height` |
| `language`, `languages` | `lang` |
| `playbackRates` | The speed menu offers fixed rates |
| `inactivityTimeout`, `breakpoints` | No replacement |

### `.player` is gone

0.x exposed the Video.js 8 player as `el.player`. 1.0 replaces it with:

| 0.x | 1.0 |
| --- | --- |
| `el.player.play()`, `el.player.currentTime(30)` | `el.play()`, `el.currentTime = 30` |
| `el.player.src(...)` | `el.src = url` or `el.uuid = uuid` |
| `el.player.poster(url)` | `el.poster = url` |
| `el.player.qualityLevels()` | `el.store.videoRenditionList`, `el.store.selectVideoRendition(id)` |
| `el.player.textTracks()` | `el.store.textTrackList`, or `el.media.textTracks` |
| `el.player.tech().vhs` | `el.media.engine` (the hls.js instance) |

`el.store` is the [Video.js 10 player store](https://videojs.org/docs/framework/html/reference/api/player-store), and `el.media` is the inner [`<hlsjs-video>`](https://videojs.org/docs/framework/html/reference/components/hlsjs-video) element.

### `on()`, `off()` and `ready()` are gone

Use `addEventListener()` on `<uc-video>`:

```js
// 0.x
el.on("play", onPlay);
el.ready(() => el.player.play());

// 1.0
el.addEventListener("play", onPlay);
el.addEventListener("loadedmetadata", () => el.play(), { once: true });
```

`el.play()` before the video loads is fine too: it waits for the media, like `<video>` does.

Only these events are re-dispatched: `play`, `pause`, `playing`, `ended`, `timeupdate`, `seeking`, `seeked`, `loadedmetadata`, `volumechange`, `ratechange`, `error`, `qualitychange`, `uuidchange` and `fullscreenchange`. For any other media event, listen on `el.media`.

### Subtitle styling

Subtitles are now drawn by the browser, so `::part(subtitles)` takes `::cue`. Write `uc-video::part(subtitles)::cue { color: yellow; }` instead of styling the part directly. The subtitle settings menu (font, color, background) is gone. Viewers can set these in their operating system's caption preferences.

### Less is downloaded up front

- `preload` now defaults to `metadata`, not `auto`. An idle player loads the manifest and one segment, instead of buffering ahead. Set `preload="auto"` to get the old behaviour.
- The new `loading` attribute defaults to `lazy`: a player below the fold loads nothing until it nears the viewport. Set `loading="eager"` to load right away. `play()` always loads.

### Browser support

1.0 needs Chrome and Edge 111+, Firefox 121+, and Safari 16.4+ on macOS and iOS.

### Covers

The cover now comes from the Uploadcare CDN's [videoframe transformation](https://uploadcare.com/docs/transformations/videoframe/) instead of a frame captured in the browser:

- The player no longer seeks to `poster-offset` and back, and downloads no video to show the cover.
- A cover shows with `preload="none"` and `autoplay` too, and with no `poster-offset` (the first frame).
- `poster-offset` also takes `90s` and a share of the duration, like `25%`.
- `no-cover` turns the generated cover off.
- A player with only `src` and no `uuid` shows no generated cover.
