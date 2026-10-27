import { UCVideo } from './UCVideo';

if (!customElements.get('uc-video')) {
  customElements.define('uc-video', UCVideo);
}

export type {
  Autoplay,
  CrossOrigin,
  Loading,
  Preload,
  Skin,
  SubtitleTrack,
  UCVideoOptions,
} from './config';
export { PACKAGED_SKINS, type PackagedSkin } from './skins';
export { FORWARDED_MEDIA_EVENTS, type PlayerStore, UCVideo } from './UCVideo';

declare global {
  interface HTMLElementTagNameMap {
    'uc-video': UCVideo;
  }
}
