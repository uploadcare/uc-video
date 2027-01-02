import { afterEach, describe, expect, it } from 'vitest';
import { UCVideo } from '../src/index';

// Exercise the real Video.js player without loading a remote video source.
class PosterTestVideo extends UCVideo {
  override _initPlugins() {}
  override _calculateSrcUrl() {}
}

customElements.define('poster-test-video', PosterTestVideo);

const firstPoster =
  'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>';
const secondPoster =
  'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="2"/>';

let element: PosterTestVideo;

async function mount() {
  element = document.createElement('poster-test-video') as PosterTestVideo;
  element.setAttribute('poster', firstPoster);
  document.body.appendChild(element);
  await new Promise<void>((resolve) => element.player.ready(resolve));
  return element;
}

afterEach(() => {
  element?.remove();
});

describe('poster attribute', () => {
  it('clears the current poster when the attribute is removed', async () => {
    const video = await mount();
    expect(video.player.poster()).toBe(firstPoster);

    video.removeAttribute('poster');
    expect(video.hasAttribute('poster')).toBe(false);
    expect(video.player.poster()).toBe('');

    video.setAttribute('poster', secondPoster);
    expect(video.player.poster()).toBe(secondPoster);
  });

  it('clears the poster when the corresponding property is reset', async () => {
    const video = await mount();
    Object.assign(video, { poster: null });
    expect(video.hasAttribute('poster')).toBe(false);
    expect(video.player.poster()).toBe('');
  });

  it('still supports replacing the poster and setting an empty value', async () => {
    const video = await mount();
    video.setAttribute('poster', secondPoster);
    expect(video.player.poster()).toBe(secondPoster);

    video.setAttribute('poster', '');
    expect(video.player.poster()).toBe('');
  });
});
