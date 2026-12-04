import type { CrossOrigin, MediaTrack } from '../config';
import { absolutizeStoryboard, isStoryboard } from './storyboard';
import { toWebVTT } from './toWebVTT';

/** A track to render, and whether uc-video discovered it rather than the page supplying it. */
export type TrackRequest = MediaTrack & { auto?: boolean };

type OwnedTrack = {
  el: HTMLTrackElement;
  /** An object URL to revoke, for tracks fetched and rewritten here. */
  objectUrl: string | null;
};

const isText = (track: MediaTrack) =>
  (track.kind ?? 'subtitles') !== 'metadata';

/** Fetched and served from an object URL; other metadata tracks are passed through by URL. */
const isFetched = (track: MediaTrack) => isText(track) || isStoryboard(track);

/**
 * Owns the `<track>` children of the inner media element.
 *
 * Subtitles and captions are fetched here rather than by the browser so SRT can
 * be detected by content: CDN URLs have no file extension. Storyboards are
 * fetched too, to make their sprite URLs absolute (see `absolutizeStoryboard`).
 */
export class Tracks {
  #media: HTMLElement;
  crossOrigin: CrossOrigin;
  #owned: OwnedTrack[] = [];
  #requested = '[]';
  #generation = 0;

  constructor(media: HTMLElement, crossOrigin: CrossOrigin) {
    this.#media = media;
    this.crossOrigin = crossOrigin;
  }

  async setTracks(tracks: TrackRequest[]) {
    const requested = JSON.stringify(tracks);
    if (requested === this.#requested) return;

    this.#requested = requested;
    const generation = ++this.#generation;

    const urls = await Promise.all(
      tracks.map((track) => (isFetched(track) ? this.#load(track) : track.src)),
    );

    if (generation !== this.#generation) {
      tracks.forEach((track, i) => {
        if (isFetched(track) && urls[i]) URL.revokeObjectURL(urls[i]);
      });
      return;
    }

    const chosenLanguage = this.#owned.find(
      ({ el }) => el.kind !== 'metadata' && el.track.mode === 'showing',
    )?.el.srclang;
    const keepChoice =
      chosenLanguage !== undefined &&
      tracks.some(
        (track, i) =>
          urls[i] && isText(track) && track.srclang === chosenLanguage,
      );

    this.#removeOwned();

    tracks.forEach((track, index) => {
      const url = urls[index];
      if (!url) return;

      const el = document.createElement('track');
      el.kind = track.kind ?? 'subtitles';
      el.src = url;
      if (track.srclang) el.srclang = track.srclang;
      if (track.label) el.label = track.label;
      if (track.auto) el.setAttribute('data-uc-auto', '');
      el.default =
        keepChoice && isText(track)
          ? track.srclang === chosenLanguage
          : Boolean(track.default);

      this.#media.append(el);
      this.#owned.push({ el, objectUrl: isFetched(track) ? url : null });
    });

    const preferred = this.#owned.find(
      ({ el }) => el.default && el.kind !== 'metadata',
    )?.el;
    if (preferred) this.#enable(preferred, 'showing', generation);

    // Storyboards are read by the time slider, never rendered: hidden, not showing.
    for (const { el } of this.#owned) {
      if (el.kind === 'metadata') this.#enable(el, 'hidden', generation);
    }
  }

  // Video.js copies these into the inner <video>, where the browser ignores `default`
  // on tracks added after load, so the preferred one is switched on here.
  async #enable(
    el: HTMLTrackElement,
    mode: 'showing' | 'hidden',
    generation: number,
  ) {
    // The media element upgrades once the lazily loaded engine defines it.
    await customElements.whenDefined(this.#media.localName);

    const { textTracks } = this.#media as HTMLElement & {
      textTracks?: TextTrackList;
    };
    if (!textTracks) return;

    const tryEnable = () => {
      if (generation !== this.#generation) return true;
      const tracks = Array.from(textTracks);
      const match = tracks.find(
        (track) =>
          track.label === el.label &&
          track.language === el.srclang &&
          track.kind === el.kind,
      );
      if (!match) return false;
      if (mode === 'hidden') {
        if (match.mode === 'disabled') match.mode = 'hidden';
      } else if (!tracks.some((track) => track.mode === 'showing')) {
        match.mode = 'showing';
      }
      return true;
    };

    if (tryEnable()) return;
    const onAddTrack = () => {
      if (tryEnable()) textTracks.removeEventListener('addtrack', onAddTrack);
    };
    textTracks.addEventListener('addtrack', onAddTrack);
  }

  destroy() {
    this.#generation++;
    this.#requested = '[]';
    this.#removeOwned();
  }

  #removeOwned() {
    for (const { el, objectUrl } of this.#owned) {
      el.remove();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
    this.#owned = [];
  }

  async #load(track: MediaTrack) {
    try {
      const response = await fetch(track.src, {
        credentials:
          this.crossOrigin === 'use-credentials' ? 'include' : 'same-origin',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const text = await response.text();
      const vtt = isStoryboard(track)
        ? absolutizeStoryboard(text, new URL(track.src, location.href).href)
        : toWebVTT(text);

      if (!vtt.includes('-->')) {
        throw new Error(
          isStoryboard(track)
            ? 'Not a WebVTT file'
            : 'Not a WebVTT or SRT file',
        );
      }

      return URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    } catch (error) {
      console.error(
        `[uc-video] Failed to load ${isStoryboard(track) ? 'the storyboard' : 'subtitles'} from ${track.src}:`,
        error,
      );
      return null;
    }
  }
}
