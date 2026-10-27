import type { CrossOrigin, SubtitleTrack } from '../config';
import { toWebVTT } from './toWebVTT';

type OwnedTrack = {
  el: HTMLTrackElement;
  url: string;
};

/**
 * Owns the `<track>` children of the inner media element. Tracks are fetched
 * here rather than by the browser so SRT can be detected by content: CDN URLs
 * have no file extension.
 */
export class Subtitles {
  #media: HTMLElement;
  crossOrigin: CrossOrigin;
  #owned: OwnedTrack[] = [];
  #requested = '[]';
  #generation = 0;

  constructor(media: HTMLElement, crossOrigin: CrossOrigin) {
    this.#media = media;
    this.crossOrigin = crossOrigin;
  }

  async setTracks(tracks: SubtitleTrack[]) {
    const requested = JSON.stringify(tracks);
    if (requested === this.#requested) return;

    this.#requested = requested;
    const generation = ++this.#generation;

    const urls = await Promise.all(tracks.map((track) => this.#load(track)));

    if (generation !== this.#generation) {
      for (const url of urls) {
        if (url) URL.revokeObjectURL(url);
      }
      return;
    }

    const chosenLanguage = this.#owned.find(
      ({ el }) => el.track.mode === 'showing',
    )?.el.srclang;
    const keepChoice =
      chosenLanguage !== undefined &&
      tracks.some((track, i) => urls[i] && track.srclang === chosenLanguage);

    this.#removeOwned();

    tracks.forEach((track, index) => {
      const url = urls[index];
      if (!url) return;

      const el = document.createElement('track');
      el.kind = track.kind ?? 'subtitles';
      el.src = url;
      if (track.srclang) el.srclang = track.srclang;
      if (track.label) el.label = track.label;
      el.default = keepChoice
        ? track.srclang === chosenLanguage
        : Boolean(track.default);

      this.#media.append(el);
      this.#owned.push({ el, url });
    });

    const preferred = this.#owned.find(({ el }) => el.default)?.el;
    if (preferred) this.#show(preferred, generation);
  }

  // Video.js copies these into the inner <video>, where the browser ignores `default`
  // on tracks added after load, so the preferred one is switched on here.
  async #show(el: HTMLTrackElement, generation: number) {
    // The media element upgrades once the lazily loaded engine defines it.
    await customElements.whenDefined(this.#media.localName);

    const { textTracks } = this.#media as HTMLElement & {
      textTracks?: TextTrackList;
    };
    if (!textTracks) return;

    const tryShow = () => {
      if (generation !== this.#generation) return true;
      const tracks = Array.from(textTracks);
      const match = tracks.find(
        (track) =>
          track.label === el.label &&
          track.language === el.srclang &&
          track.kind === el.kind,
      );
      if (!match) return false;
      if (!tracks.some((track) => track.mode === 'showing')) {
        match.mode = 'showing';
      }
      return true;
    };

    if (tryShow()) return;
    const onAddTrack = () => {
      if (tryShow()) textTracks.removeEventListener('addtrack', onAddTrack);
    };
    textTracks.addEventListener('addtrack', onAddTrack);
  }

  destroy() {
    this.#generation++;
    this.#removeOwned();
  }

  #removeOwned() {
    for (const { el, url } of this.#owned) {
      el.remove();
      URL.revokeObjectURL(url);
    }
    this.#owned = [];
  }

  async #load(track: SubtitleTrack) {
    try {
      const response = await fetch(track.src, {
        credentials:
          this.crossOrigin === 'use-credentials' ? 'include' : 'same-origin',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const vtt = toWebVTT(await response.text());

      if (!vtt.includes('-->')) {
        throw new Error('Not a WebVTT or SRT file');
      }

      return URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    } catch (error) {
      console.error(
        `[uc-video] Failed to load subtitles from ${track.src}:`,
        error,
      );
      return null;
    }
  }
}
