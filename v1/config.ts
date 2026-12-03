import type { Codec } from './codecs/codecs';
import type { PackagedSkin } from './skins';

export const DEFAULT_CDN_CNAME = 'https://ucarecdn.com';
export const PREFIXED_CDN_BASE = 'https://ucarecd.net';

export type Autoplay = boolean | 'muted' | 'play' | 'any';
export type CrossOrigin = 'anonymous' | 'use-credentials' | null;
export type Preload = 'none' | 'metadata' | 'auto';
export type Loading = 'lazy' | 'eager';

/** A packaged Video.js skin, or the tag name of a custom skin element (it must contain a hyphen). */
export type Skin = PackagedSkin | `${string}-${string}`;

/**
 * A text track for the player: subtitles or captions (WebVTT or SRT), or a
 * storyboard for time-slider previews (`kind: 'metadata'`, `label: 'thumbnails'`,
 * a WebVTT file of image cues with `#xywh` sprite fragments).
 */
export type MediaTrack = {
  src: string;
  kind?: 'subtitles' | 'captions' | 'metadata';
  srclang?: string;
  label?: string;
  default?: boolean;
};

/** @deprecated Use `MediaTrack`. */
export type SubtitleTrack = MediaTrack;

/** `auto` adds the subtitles and storyboards Uploadcare has for `uuid`; `none` turns that off. */
export type AutoTracks = 'auto' | 'none';

export type UCVideoOptions = {
  uuid: string;
  cdnCname: string;
  pubKey: string;
  src: string;
  posterOffset: string;
  noCover: boolean;
  autoTracks: AutoTracks;
  showLogo: boolean;
  poster: string;
  skin: Skin;
  codec: Codec;

  autoplay: Autoplay;
  controls: boolean;
  loop: boolean;
  muted: boolean;
  playsinline: boolean;
  preload: Preload;
  loading: Loading;
  crossorigin: CrossOrigin;
  controlslist: string;
  disablepictureinpicture: boolean;
  disableremoteplayback: boolean;

  width: number | string;
  height: number | string;
};

type OptionKind =
  | 'string'
  | 'boolean'
  | 'autoplay'
  | 'crossorigin'
  | 'codec'
  | 'autoTracks'
  | 'loading'
  | 'size';

type OptionSpec<K extends keyof UCVideoOptions> = {
  kind: OptionKind;
  initial: UCVideoOptions[K];
};

export const OPTIONS: { [K in keyof UCVideoOptions]: OptionSpec<K> } = {
  uuid: { kind: 'string', initial: '' },
  cdnCname: { kind: 'string', initial: '' },
  pubKey: { kind: 'string', initial: '' },
  src: { kind: 'string', initial: '' },
  posterOffset: { kind: 'string', initial: '' },
  // Boolean attributes are true when present; `no-cover` turns the generated cover off.
  noCover: { kind: 'boolean', initial: false },
  autoTracks: { kind: 'autoTracks', initial: 'auto' },
  showLogo: { kind: 'boolean', initial: true },
  poster: { kind: 'string', initial: '' },
  skin: { kind: 'string', initial: 'default' },
  codec: { kind: 'codec', initial: 'auto' },

  autoplay: { kind: 'autoplay', initial: false },
  controls: { kind: 'boolean', initial: true },
  loop: { kind: 'boolean', initial: false },
  muted: { kind: 'boolean', initial: false },
  playsinline: { kind: 'boolean', initial: false },
  // Like <video>: the manifest and one segment, enough for duration and the first frame.
  preload: { kind: 'string', initial: 'metadata' },
  // Nothing loads until the player nears the viewport, like <img loading="lazy">.
  loading: { kind: 'loading', initial: 'lazy' },
  // Subtitles are fetched and storyboard sprites drawn cross-origin; Uploadcare CDN sends the headers.
  crossorigin: { kind: 'crossorigin', initial: 'anonymous' },
  controlslist: { kind: 'string', initial: 'nodownload' },
  disablepictureinpicture: { kind: 'boolean', initial: false },
  disableremoteplayback: { kind: 'boolean', initial: false },

  width: { kind: 'size', initial: '' },
  height: { kind: 'size', initial: '' },
};

export type OptionKey = keyof UCVideoOptions;

export const OPTION_KEYS = Object.keys(OPTIONS) as OptionKey[];

export const initialOptions = (): UCVideoOptions =>
  Object.fromEntries(
    OPTION_KEYS.map((key) => [key, OPTIONS[key].initial]),
  ) as UCVideoOptions;

export const toKebabCase = (key: string) =>
  key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);

// 0.x accepted both `cdn-cname` and `cdncname`; keep both spellings working.
export const ATTRIBUTE_TO_KEY: Record<string, OptionKey> = Object.fromEntries(
  OPTION_KEYS.flatMap((key) => [
    [toKebabCase(key), key],
    [key.toLowerCase(), key],
  ]),
);

export const OBSERVED_ATTRIBUTES = [...Object.keys(ATTRIBUTE_TO_KEY), 'lang'];

const parseBoolean = (value: unknown) => {
  if (typeof value === 'boolean') return value;
  if (value === null || value === undefined) return undefined;
  return value !== 'false';
};

export const normalizeOption = <K extends OptionKey>(
  key: K,
  value: unknown,
): UCVideoOptions[K] => {
  const { kind, initial } = OPTIONS[key];
  if (value === null || value === undefined) return initial;

  switch (kind) {
    case 'boolean':
      return (parseBoolean(value) ?? initial) as UCVideoOptions[K];
    case 'autoplay':
      if (value === 'muted' || value === 'play' || value === 'any') {
        return value as UCVideoOptions[K];
      }
      return (parseBoolean(value) ?? initial) as UCVideoOptions[K];
    case 'loading':
      return (value === 'eager' ? 'eager' : 'lazy') as UCVideoOptions[K];
    case 'codec':
      return (
        value === 'h264' || value === 'h265' ? value : 'auto'
      ) as UCVideoOptions[K];
    case 'autoTracks':
      return (value === 'none' ? 'none' : 'auto') as UCVideoOptions[K];
    case 'crossorigin':
      return (
        value === 'use-credentials' ? 'use-credentials' : 'anonymous'
      ) as UCVideoOptions[K];
    case 'size':
      return (
        typeof value === 'number' ? value : String(value)
      ) as UCVideoOptions[K];
    default:
      return String(value) as UCVideoOptions[K];
  }
};

/** The attribute value a property reflects to, or `null` to remove it. */
export const serializeOption = (key: OptionKey, value: unknown) => {
  const { kind, initial } = OPTIONS[key];
  if (value === initial) return null;
  if (kind === 'boolean') return value ? '' : 'false';
  if (value === true) return '';
  if (value === false || value === '') return null;
  return String(value);
};

export const toCssSize = (value: number | string) => {
  if (value === '') return '';
  if (typeof value === 'number' || /^\d+(\.\d+)?$/.test(value)) {
    return `${value}px`;
  }
  return value;
};
