import '@videojs/html/i18n';
import '@videojs/html/video/player';
import './logo/UCVideoLogo';

// The skin injects these into document.head, which doesn't reach our shadow root.
import videojsGlobalStyles from '@videojs/html/global.css?inline';
import type { HlsJsVideoElement } from '@videojs/html/media/hlsjs-video';
import type { VideoPlayerElement } from '@videojs/html/video';
import type { Events } from 'hls.js';
import {
  type CodecFamily,
  filterEngineLevels,
  resolveCodecFamily,
} from './codecs/codecs';
import {
  ATTRIBUTE_TO_KEY,
  initialOptions,
  normalizeOption,
  OBSERVED_ATTRIBUTES,
  OPTION_KEYS,
  type OptionKey,
  type SubtitleTrack,
  serializeOption,
  toCssSize,
  type UCVideoOptions,
} from './config';
import { capturePoster } from './poster/capturePoster';
import { resolveSkin } from './skins';
import { resolveSource } from './source/resolveSource';
import styles from './styles.css?inline';
import { Subtitles } from './subtitles/Subtitles';
import { timeToSeconds } from './utils/timeToSeconds';

const loadEngine = () => import('./engine');

export type PlayerStore = VideoPlayerElement['store'];

/** Native media events re-dispatched from `<uc-video>`, since they don't leave the shadow root. */
export const FORWARDED_MEDIA_EVENTS = [
  'play',
  'pause',
  'playing',
  'ended',
  'timeupdate',
  'seeking',
  'seeked',
  'loadedmetadata',
  'volumechange',
  'ratechange',
  'error',
] as const;

const MEDIA_BOOLEAN_ATTRIBUTES = [
  'loop',
  'playsinline',
  'disablepictureinpicture',
  'disableremoteplayback',
] as const satisfies OptionKey[];

const MEDIA_STRING_ATTRIBUTES = [
  'preload',
  'crossorigin',
  'controlslist',
] as const satisfies OptionKey[];

type Nodes = {
  i18n: HTMLElement;
  player: VideoPlayerElement;
  layout: HTMLElement;
  media: HlsJsVideoElement;
  logo: HTMLElement | null;
};

export class UCVideo extends HTMLElement {
  static observedAttributes = OBSERVED_ATTRIBUTES;

  // Accessors for these are defined on the prototype in the static block below.
  declare uuid: UCVideoOptions['uuid'];
  declare cdnCname: UCVideoOptions['cdnCname'];
  declare pubKey: UCVideoOptions['pubKey'];
  declare src: UCVideoOptions['src'];
  declare posterOffset: UCVideoOptions['posterOffset'];
  declare showLogo: UCVideoOptions['showLogo'];
  declare poster: UCVideoOptions['poster'];
  declare skin: UCVideoOptions['skin'];
  declare codec: UCVideoOptions['codec'];
  declare autoplay: UCVideoOptions['autoplay'];
  declare controls: UCVideoOptions['controls'];
  declare loop: UCVideoOptions['loop'];
  declare playsinline: UCVideoOptions['playsinline'];
  declare preload: UCVideoOptions['preload'];
  declare loading: UCVideoOptions['loading'];
  declare crossorigin: UCVideoOptions['crossorigin'];
  declare controlslist: UCVideoOptions['controlslist'];
  declare disablepictureinpicture: UCVideoOptions['disablepictureinpicture'];
  declare disableremoteplayback: UCVideoOptions['disableremoteplayback'];
  declare width: UCVideoOptions['width'];
  declare height: UCVideoOptions['height'];

  static {
    for (const key of OPTION_KEYS) {
      if (key === 'muted') continue;
      Object.defineProperty(UCVideo.prototype, key, {
        configurable: true,
        enumerable: true,
        get(this: UCVideo) {
          return this.#options[key];
        },
        set(this: UCVideo, value: unknown) {
          this.#setOption(key, value, true);
        },
      });
    }
  }

  #options = initialOptions();
  #tracks: SubtitleTrack[] = [];
  #nodes: Nodes | null = null;
  #sizeStyle = document.createElement('style');

  #subtitles: Subtitles | null = null;
  #tracksObserver: MutationObserver | null = null;
  #listeners: AbortController | null = null;
  #unsubscribeStore: (() => void) | null = null;

  #sourceGeneration = 0;
  #sourceTask: Promise<void> = Promise.resolve();
  #viewportObserver: IntersectionObserver | null = null;
  #nearViewport = false;
  #onNearViewport: (() => void)[] = [];
  #currentSrc = '';
  #currentUuid = '';
  #posterAbort: AbortController | null = null;
  #posterUrl = '';
  #codecFamily: CodecFamily = 'h264';
  #hookedEngines = new WeakSet<object>();
  #renditionId: string | null = null;
  #fullscreen = false;

  constructor() {
    super();

    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `${videojsGlobalStyles}\n${styles}`;
    root.append(style, this.#sizeStyle);
  }

  connectedCallback() {
    this.#upgradeProperties();
    if (!this.#nodes) this.#build();
  }

  disconnectedCallback() {
    // A synchronous move (remove + insert) keeps the player alive, like Video.js elements do.
    queueMicrotask(() => {
      if (!this.isConnected) this.#teardown();
    });
  }

  attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null,
  ) {
    if (oldValue === value) return;

    if (name === 'lang') {
      this.#applyLang();
      return;
    }

    const key = ATTRIBUTE_TO_KEY[name];
    if (key) this.#setOption(key, value, false);
  }

  /** The inner `<hlsjs-video>` element, for anything the wrapper doesn't expose. */
  get media(): HlsJsVideoElement | null {
    return this.#nodes?.media ?? null;
  }

  /** The Video.js 10 player store: state, actions and `subscribe()`. */
  get store(): PlayerStore | null {
    return this.#nodes?.player.store ?? null;
  }

  get tracks(): SubtitleTrack[] {
    return this.#tracks;
  }

  set tracks(value: SubtitleTrack[]) {
    this.#tracks = Array.isArray(value) ? value : [];
    this.#syncTracks();
  }

  get muted(): boolean {
    return this.#upgradedMedia?.muted ?? this.#options.muted;
  }

  set muted(value: boolean) {
    this.#setOption('muted', value, true);
  }

  get currentTime(): number {
    return this.#upgradedMedia?.currentTime ?? 0;
  }

  set currentTime(value: number) {
    this.#whenMedia((media) => {
      media.currentTime = value;
    });
  }

  get duration(): number {
    return this.#upgradedMedia?.duration ?? Number.NaN;
  }

  get paused(): boolean {
    return this.#upgradedMedia?.paused ?? true;
  }

  get volume(): number {
    return this.#upgradedMedia?.volume ?? 1;
  }

  set volume(value: number) {
    this.#whenMedia((media) => {
      media.volume = value;
    });
  }

  /** Like `HTMLMediaElement.play()`; waits for the playback engine to load. */
  async play(): Promise<void> {
    const nodes = this.#nodes;
    if (!nodes) throw new Error('<uc-video> is not connected');

    // An explicit play() is a reason to load, wherever the player is on the page.
    this.#markNearViewport();
    await this.#sourceTask;
    await customElements.whenDefined(nodes.media.localName);
    if (this.#nodes !== nodes) throw new Error('<uc-video> was disconnected');
    return nodes.media.play();
  }

  pause() {
    this.#whenMedia((media) => media.pause());
  }

  // The media element is a plain HTMLElement until the lazily loaded engine defines it.
  // Touching its properties before then would create own properties that shadow the real ones.
  get #upgradedMedia(): HlsJsVideoElement | null {
    const media = this.#nodes?.media;
    const ctor = media && customElements.get(media.localName);
    return media && ctor && media instanceof ctor ? media : null;
  }

  #whenMedia(fn: (media: HlsJsVideoElement) => void) {
    const nodes = this.#nodes;
    if (!nodes) return;

    const media = this.#upgradedMedia;
    if (media) {
      fn(media);
      return;
    }
    customElements.whenDefined(nodes.media.localName).then(() => {
      if (this.#nodes === nodes) fn(nodes.media);
    });
  }

  // Properties set before the element was defined shadow the prototype accessors.
  #upgradeProperties() {
    for (const key of [...OPTION_KEYS, 'tracks'] as const) {
      if (Object.hasOwn(this, key)) {
        const value = (this as Record<string, unknown>)[key];
        delete (this as Record<string, unknown>)[key];
        (this as Record<string, unknown>)[key] = value;
      }
    }
  }

  #setOption(key: OptionKey, value: unknown, reflect: boolean) {
    const normalized = normalizeOption(key, value);
    if (this.#options[key] === normalized) return;

    (this.#options as Record<OptionKey, unknown>)[key] = normalized;

    if (reflect) {
      const attribute = serializeOption(key, normalized);
      const name = key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
      if (attribute === null) this.removeAttribute(name);
      else if (this.getAttribute(name) !== attribute) {
        this.setAttribute(name, attribute);
      }
    }

    this.#apply(key);
  }

  #build() {
    const i18n = document.createElement('media-i18n');
    const player = document.createElement('video-player') as VideoPlayerElement;
    const media = document.createElement('hlsjs-video') as HlsJsVideoElement;
    // `::part(subtitles)::cue` styles the cues, which the browser renders inside the video.
    media.setAttribute('exportparts', 'video, video: subtitles');

    const layout = document.createElement(this.#layoutTagName());
    layout.append(media);
    player.append(layout);
    i18n.append(player);

    this.#nodes = { i18n, player, layout, media, logo: null };
    this.shadowRoot?.append(i18n);

    this.#listeners = new AbortController();
    const { signal } = this.#listeners;
    for (const type of FORWARDED_MEDIA_EVENTS) {
      media.addEventListener(type, () => this.#forward(type), { signal });
    }
    // Fires once the hls.js engine exists and before it loads the manifest.
    media.addEventListener('loadstart', () => this.#hookEngine(), { signal });

    this.#subtitles = new Subtitles(media, this.#options.crossorigin);
    this.#tracksObserver = new MutationObserver(() => this.#syncTracks());
    this.#tracksObserver.observe(this, {
      childList: true,
      subtree: true,
      attributeFilter: ['src', 'kind', 'srclang', 'label', 'default'],
    });

    this.#viewportObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.#markNearViewport();
        }
      },
      { rootMargin: '200px' },
    );
    this.#viewportObserver.observe(this);

    this.#unsubscribeStore = player.store.subscribe(() =>
      this.#onStoreChange(),
    );

    for (const key of OPTION_KEYS) {
      if (key !== 'controls' && key !== 'skin') this.#apply(key, true);
    }
    this.#applyLang();
    this.#syncTracks();

    loadEngine().catch((error) => {
      console.error('[uc-video] Failed to load the playback engine:', error);
    });
  }

  #teardown() {
    this.#sourceGeneration++;
    this.#posterAbort?.abort();
    this.#revokePoster();
    this.#subtitles?.destroy();
    this.#tracksObserver?.disconnect();
    this.#viewportObserver?.disconnect();
    this.#listeners?.abort();
    this.#unsubscribeStore?.();
    this.#nodes?.i18n.remove();

    this.#subtitles = null;
    this.#tracksObserver = null;
    this.#viewportObserver = null;
    this.#nearViewport = false;
    this.#onNearViewport = [];
    this.#listeners = null;
    this.#unsubscribeStore = null;
    this.#nodes = null;
    this.#currentSrc = '';
    this.#currentUuid = '';
    this.#renditionId = null;
    this.#fullscreen = false;
  }

  #apply(key: OptionKey, initial = false) {
    const nodes = this.#nodes;

    if (key === 'width' || key === 'height') {
      this.#applySize();
      return;
    }
    if (!nodes) return;

    const { media } = nodes;
    const options = this.#options;

    switch (key) {
      case 'uuid':
      case 'cdnCname':
      case 'pubKey':
      case 'src':
        // During build, one source update covers all four keys.
        if (!initial || key === 'src') this.#sourceTask = this.#updateSource();
        return;
      case 'loading':
        if (options.loading === 'eager') this.#markNearViewport();
        return;
      case 'poster':
        // An explicit poster shows right away, before the source resolves.
        this.#updatePoster();
        return;
      case 'posterOffset':
        if (!initial) this.#updatePoster();
        return;
      case 'showLogo':
        this.#applyLogo();
        return;
      case 'controls':
      case 'skin':
        this.#swapLayout();
        return;
      case 'muted':
        media.toggleAttribute('muted', options.muted);
        this.#whenMedia((upgraded) => {
          upgraded.muted = options.muted;
        });
        return;
      case 'autoplay':
        return;
      case 'codec':
        if (!initial) this.#reloadForCodec();
        return;
    }

    if ((MEDIA_BOOLEAN_ATTRIBUTES as readonly OptionKey[]).includes(key)) {
      media.toggleAttribute(key, Boolean(options[key]));
      return;
    }

    if ((MEDIA_STRING_ATTRIBUTES as readonly OptionKey[]).includes(key)) {
      const value = options[key];
      if (value) media.setAttribute(key, String(value));
      else media.removeAttribute(key);

      if (key === 'crossorigin' && this.#subtitles) {
        this.#subtitles.crossOrigin = options.crossorigin;
      }
      if (key === 'preload' && !initial) this.#updatePoster();
    }
  }

  #applySize() {
    const width = toCssSize(this.#options.width);
    const height = toCssSize(this.#options.height);
    const rules = [
      width && `width: ${width};`,
      height && `height: ${height};`,
      width && height && 'aspect-ratio: auto;',
    ].filter(Boolean);

    this.#sizeStyle.textContent = rules.length
      ? `:host { ${rules.join(' ')} }`
      : '';
  }

  #applyLang() {
    const lang =
      this.getAttribute('lang') ||
      this.parentElement?.closest('[lang]')?.getAttribute('lang') ||
      document.documentElement.lang ||
      'en';
    this.#nodes?.i18n.setAttribute('lang', lang);
  }

  #applyLogo() {
    const nodes = this.#nodes;
    if (!nodes) return;

    if (this.#options.showLogo && !nodes.logo) {
      nodes.logo = document.createElement('uc-video-logo');
      // `uc-video::part(logo)` lets pages move it, e.g. for a custom skin.
      nodes.logo.setAttribute('part', 'logo');
      nodes.layout.append(nodes.logo);
    } else if (!this.#options.showLogo && nodes.logo) {
      nodes.logo.remove();
      nodes.logo = null;
    }
  }

  #layoutTagName() {
    return this.#options.controls
      ? resolveSkin(this.#options.skin)
      : 'media-container';
  }

  #swapLayout() {
    const nodes = this.#nodes;
    if (!nodes) return;

    const tagName = this.#layoutTagName();
    if (nodes.layout.localName === tagName) return;

    const layout = document.createElement(tagName);
    // Moved synchronously, so the media element keeps its engine.
    layout.append(...nodes.layout.childNodes);
    nodes.layout.replaceWith(layout);
    nodes.layout = layout;
  }

  async #updateSource() {
    const nodes = this.#nodes;
    if (!nodes) return;

    const generation = ++this.#sourceGeneration;
    const { src, uuid, cdnCname, pubKey } = this.#options;

    let url: string;
    try {
      [url, this.#codecFamily] = await Promise.all([
        resolveSource({ src, uuid, cdnCname, pubKey }),
        resolveCodecFamily(this.#options.codec),
      ]);
    } catch (error) {
      console.error('[uc-video] Failed to resolve the video source:', error);
      return;
    }

    if (generation !== this.#sourceGeneration || url === this.#currentSrc) {
      return;
    }

    if (url) await this.#whenNearViewport();
    if (generation !== this.#sourceGeneration) return;

    this.#currentSrc = url;
    if (url) nodes.media.setAttribute('src', url);
    else nodes.media.removeAttribute('src');

    this.#updatePoster();
    this.#autoplay();

    const appliedUuid = src ? '' : uuid;
    if (appliedUuid && appliedUuid !== this.#currentUuid) {
      this.dispatchEvent(
        new CustomEvent('uuidchange', { detail: { uuid: appliedUuid } }),
      );
    }
    this.#currentUuid = appliedUuid;
  }

  #markNearViewport() {
    if (this.#nearViewport) return;
    this.#nearViewport = true;
    this.#viewportObserver?.disconnect();
    for (const resolve of this.#onNearViewport.splice(0)) resolve();
  }

  #whenNearViewport(): Promise<void> {
    if (this.#nearViewport || this.#options.loading === 'eager') {
      return Promise.resolve();
    }
    return new Promise((resolve) => this.#onNearViewport.push(resolve));
  }

  #hookEngine() {
    const engine = this.#upgradedMedia?.engine;
    if (!engine || this.#hookedEngines.has(engine)) return;
    this.#hookedEngines.add(engine);

    // H.264 and H.265 ladders would otherwise both show up in the quality menu.
    // A string, not Hls.Events: hls.js stays out of the main chunk.
    engine.on('hlsManifestParsed' as Events.MANIFEST_PARSED, () => {
      filterEngineLevels(engine, this.#codecFamily);
    });
  }

  // Levels dropped for the old codec are gone, so the manifest has to be read again.
  async #reloadForCodec() {
    const family = await resolveCodecFamily(this.#options.codec);
    if (family === this.#codecFamily) return;
    this.#codecFamily = family;
    if (this.#currentSrc) this.#whenMedia((media) => media.load());
  }

  #updatePoster() {
    const nodes = this.#nodes;
    if (!nodes) return;

    this.#posterAbort?.abort();
    this.#posterAbort = null;
    this.#revokePoster();

    const { poster, posterOffset, preload, autoplay, crossorigin } =
      this.#options;

    if (poster) {
      nodes.player.setAttribute('poster', poster);
      return;
    }
    nodes.player.removeAttribute('poster');

    // Nothing to capture, or the viewer asked not to download ahead, or playback starts right away.
    if (!this.#currentSrc || preload === 'none' || autoplay) return;

    let time = 0;
    try {
      time = posterOffset ? timeToSeconds(posterOffset) : 0;
    } catch (error) {
      console.warn('[uc-video] Invalid poster-offset:', error);
    }
    // The player's own first segment already shows the first frame.
    if (time === 0) return;

    const abort = new AbortController();
    this.#posterAbort = abort;
    const src = this.#currentSrc;

    // After the player has read the manifest: the playlists are cached as immutable,
    // so the capture reuses them, and it picks the rendition the player chose.
    this.#whenMetadataLoaded(nodes.media, abort.signal)
      .then(() =>
        capturePoster({
          src,
          time,
          crossOrigin: crossorigin,
          codecFamily: this.#codecFamily,
          targetHeight:
            this.store?.activeVideoRendition?.height ??
            (this.clientHeight || 360) * window.devicePixelRatio,
          signal: abort.signal,
        }),
      )
      .then((blob) => {
        if (abort.signal.aborted || !this.#nodes) return;
        this.#posterUrl = URL.createObjectURL(blob);
        this.#nodes.player.setAttribute('poster', this.#posterUrl);
      })
      .catch((error) => {
        if (abort.signal.aborted) return;
        console.warn('[uc-video] Failed to capture a poster frame:', error);
      });
  }

  #whenMetadataLoaded(media: HlsJsVideoElement, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      if ((this.#upgradedMedia?.readyState ?? 0) >= 1) {
        resolve();
        return;
      }
      media.addEventListener('loadedmetadata', () => resolve(), {
        once: true,
        signal,
      });
      signal.addEventListener('abort', () => reject(signal.reason), {
        once: true,
      });
    });
  }

  #revokePoster() {
    if (this.#posterUrl) URL.revokeObjectURL(this.#posterUrl);
    this.#posterUrl = '';
  }

  async #autoplay() {
    const mode = this.#options.autoplay;
    if (!mode) return;

    await customElements.whenDefined('hlsjs-video');
    const media = this.#nodes?.media;
    if (!media) return;

    if (mode === 'muted') media.muted = true;

    try {
      await media.play();
    } catch (error) {
      if (mode !== 'any' || (error as Error)?.name !== 'NotAllowedError') {
        return;
      }
      media.muted = true;
      await media.play().catch(() => {});
    }
  }

  #syncTracks() {
    if (!this.#subtitles) return;

    const childTracks = Array.from(
      this.querySelectorAll<HTMLTrackElement>(':scope > track'),
      (el): SubtitleTrack => ({
        src: el.src,
        kind: el.kind === 'captions' ? 'captions' : 'subtitles',
        srclang: el.srclang,
        label: el.label,
        default: el.default,
      }),
    );

    this.#subtitles.setTracks(
      [...childTracks, ...this.#tracks].filter((track) => track?.src),
    );
  }

  #onStoreChange() {
    const store = this.#nodes?.player.store;
    if (!store) return;

    const rendition = store.activeVideoRendition;
    const renditionId = rendition?.id ?? null;
    if (renditionId !== this.#renditionId) {
      this.#renditionId = renditionId;
      if (rendition) {
        this.dispatchEvent(
          new CustomEvent('qualitychange', { detail: { rendition } }),
        );
      }
    }

    if (store.isFullscreen !== this.#fullscreen) {
      this.#fullscreen = store.isFullscreen;
      this.dispatchEvent(
        new CustomEvent('fullscreenchange', {
          detail: { isFullscreen: this.#fullscreen },
        }),
      );
    }
  }

  #forward(type: (typeof FORWARDED_MEDIA_EVENTS)[number]) {
    this.dispatchEvent(
      type === 'error'
        ? new CustomEvent('error', {
            detail: { error: this.#nodes?.media.error },
          })
        : new Event(type),
    );
  }
}
