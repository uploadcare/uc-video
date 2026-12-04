import { describe, expect, it } from 'vitest';
import type { UCVideo } from '../index';
import '../index';

// Runs against real Uploadcare ABS when a UUID is given:
//   VITE_UC_VIDEO_SMOKE_UUID=<uuid> [VITE_UC_VIDEO_SMOKE_CDN=<cdn base>] npm test
// Playwright's Chromium can't decode H.264, so this checks delivery, not decoding.
const uuid = import.meta.env.VITE_UC_VIDEO_SMOKE_UUID as string | undefined;
const cdn =
  (import.meta.env.VITE_UC_VIDEO_SMOKE_CDN as string | undefined) ?? '';

describe.skipIf(!uuid)('Uploadcare ABS smoke test', () => {
  it('resolves the manifest and finds the rendition ladder', async () => {
    document.body.innerHTML = `<uc-video uuid="${uuid}" cdn-cname="${cdn}" preload="none"></uc-video>`;
    const el = document.querySelector('uc-video') as UCVideo;

    await expect
      .poll(() => el.media?.getAttribute('src'))
      .toContain(`/${uuid}/adaptive_video/`);

    const response = await fetch(el.media?.getAttribute('src') ?? '');
    const manifest = await response.text();

    expect(response.ok).toBe(true);
    expect(manifest.startsWith('#EXTM3U')).toBe(true);
    expect(manifest.match(/#EXT-X-STREAM-INF/g)?.length).toBeGreaterThan(0);
  });

  it.each([['0'], ['1:00'], ['100%']])(
    'serves a JPEG cover at poster-offset=%s',
    async (offset) => {
      document.body.innerHTML = `<uc-video uuid="${uuid}" cdn-cname="${cdn}" poster-offset="${offset}" preload="none"></uc-video>`;
      const el = document.querySelector('uc-video') as UCVideo;
      const poster = () =>
        el.shadowRoot?.querySelector('video-player')?.getAttribute('poster');

      await expect
        .poll(poster, { timeout: 10_000 })
        .toContain(`/${uuid}/videoframe/`);

      const response = await fetch(poster() ?? '');
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/jpeg');
    },
  );
});
