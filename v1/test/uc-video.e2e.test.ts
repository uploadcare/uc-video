import { getPrefixedCdnBaseAsync } from '@uploadcare/cname-prefix/async';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UCVideo } from '../index';
import '../index';
import { resolveSource } from '../source/resolveSource';
import { toWebVTT } from '../subtitles/toWebVTT';

const HLS = '/v1/test/fixtures/hls/master.m3u8';
const EN_VTT = '/v1/test/fixtures/subtitles/en.vtt';
const DE_SRT = '/v1/test/fixtures/subtitles/de.srt';
const NOT_SUBTITLES = '/v1/test/fixtures/subtitles/not-subtitles.html';

const mount = (attributes = '', children = '') => {
  document.body.innerHTML = `<uc-video style="width: 640px" ${attributes}>${children}</uc-video>`;
  return document.querySelector('uc-video') as UCVideo;
};

const query = <T extends Element = HTMLElement>(
  el: UCVideo,
  selector: string,
) => el.shadowRoot?.querySelector(selector) as T | null;

const player = (el: UCVideo) => query(el, 'video-player');

const nextEvent = (target: EventTarget, type: string) =>
  new Promise<Event>((resolve) =>
    target.addEventListener(type, resolve, { once: true }),
  );

const trackLabels = (el: UCVideo) =>
  Array.from(el.media?.querySelectorAll('track') ?? [], (track) => track.label);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('resolveSource', () => {
  const input = { src: '', uuid: '', cdnCname: '', pubKey: '' };

  it('prefers src over everything else', async () => {
    await expect(
      resolveSource({
        ...input,
        src: 'https://example.com/a.m3u8?token=1',
        uuid: 'abc',
        cdnCname: 'https://cdn.example.com',
      }),
    ).resolves.toBe('https://example.com/a.m3u8?token=1');
  });

  it('builds the adaptive_video URL from cdn-cname and uuid', async () => {
    await expect(
      resolveSource({
        ...input,
        uuid: 'abc',
        cdnCname: 'https://cdn.example.com/',
      }),
    ).resolves.toBe('https://cdn.example.com/abc/adaptive_video/');
  });

  it('derives the ucarecd.net subdomain from pub-key', async () => {
    const base = await getPrefixedCdnBaseAsync(
      'demopublickey',
      'https://ucarecd.net',
    );
    const url = await resolveSource({
      ...input,
      uuid: 'abc',
      pubKey: 'demopublickey',
    });

    expect(url).toBe(`${base}/abc/adaptive_video/`);
    expect(new URL(url).hostname).toMatch(/^[0-9a-z]{10}\.ucarecd\.net$/);
  });

  it('falls back to ucarecdn.com and warns', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(resolveSource({ ...input, uuid: 'abc' })).resolves.toBe(
      'https://ucarecdn.com/abc/adaptive_video/',
    );
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('returns nothing without src or uuid', async () => {
    await expect(resolveSource(input)).resolves.toBe('');
  });
});

describe('uc-video', () => {
  it('renders the player, skin and hls.js media in its shadow root', async () => {
    const el = mount(
      `uuid="abc" cdn-cname="https://cdn.example.com" preload="none"`,
    );

    expect(
      query(el, 'media-i18n > video-player > video-skin > hlsjs-video'),
    ).not.toBeNull();
    await expect
      .poll(() => el.media?.getAttribute('src'))
      .toBe('https://cdn.example.com/abc/adaptive_video/');
    await expect.poll(() => customElements.get('hlsjs-video')).toBeDefined();
  });

  it('accepts the 0.x lowercase attribute spellings', async () => {
    const el = mount(
      `uuid="abc" cdncname="https://cdn.example.com" showlogo="false" preload="none"`,
    );

    await expect
      .poll(() => el.media?.getAttribute('src'))
      .toBe('https://cdn.example.com/abc/adaptive_video/');
    expect(query(el, 'uc-video-logo')).toBeNull();
  });

  it('switches source and fires uuidchange when uuid changes', async () => {
    const el = mount(
      `uuid="a" cdn-cname="https://cdn.example.com" preload="none"`,
    );
    await expect.poll(() => el.media?.getAttribute('src')).toContain('/a/');

    const changed = nextEvent(el, 'uuidchange');
    el.uuid = 'b';

    expect(((await changed) as CustomEvent).detail).toEqual({ uuid: 'b' });
    expect(el.media?.getAttribute('src')).toBe(
      'https://cdn.example.com/b/adaptive_video/',
    );
    expect(el.getAttribute('uuid')).toBe('b');
  });

  it('plays the HLS stream and exposes renditions', async () => {
    const el = mount(`src="${HLS}" muted`);
    const qualityChange = nextEvent(el, 'qualitychange');

    await nextEvent(el, 'loadedmetadata');
    await expect.poll(() => el.store?.videoRenditionList.length).toBe(2);
    expect(el.duration).toBeCloseTo(6, 0);

    const playing = nextEvent(el, 'playing');
    await el.play();
    await playing;
    expect(el.paused).toBe(false);

    const event = (await qualityChange) as CustomEvent;
    expect(event.detail.rendition.height).toBeGreaterThan(0);

    const paused = nextEvent(el, 'pause');
    el.pause();
    await paused;
    expect(el.paused).toBe(true);
  });

  it('proxies currentTime, volume and muted', async () => {
    const el = mount(`src="${HLS}"`);
    await nextEvent(el, 'loadedmetadata');

    const seeked = nextEvent(el, 'seeked');
    el.currentTime = 3;
    await seeked;
    expect(el.currentTime).toBeCloseTo(3, 0);

    el.volume = 0.5;
    expect(el.media?.volume).toBe(0.5);

    el.muted = true;
    expect(el.media?.muted).toBe(true);
    expect(el.hasAttribute('muted')).toBe(true);
  });

  it('captures a poster at poster-offset without seeking the visible player', async () => {
    const el = mount(`src="${HLS}" poster-offset="0:02"`);

    await expect
      .poll(() => player(el)?.getAttribute('poster'), { timeout: 10_000 })
      .toMatch(/^blob:/);
    expect(el.currentTime).toBe(0);
    expect(el.store?.poster).toMatch(/^blob:/);
  });

  it('uses the poster attribute instead of capturing one', async () => {
    const el = mount(`src="${HLS}" poster="https://example.com/poster.jpg"`);

    expect(player(el)?.getAttribute('poster')).toBe(
      'https://example.com/poster.jpg',
    );
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(player(el)?.getAttribute('poster')).toBe(
      'https://example.com/poster.jpg',
    );
  });

  it('skips poster capture with preload="none"', async () => {
    const el = mount(`src="${HLS}" preload="none"`);

    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(player(el)?.hasAttribute('poster')).toBe(false);
  });

  it('shows the logo by default and toggles it with show-logo', async () => {
    const el = mount(`preload="none"`);

    const logo = query(el, 'video-skin > uc-video-logo');
    expect(logo?.querySelector('a')?.href).toContain('uploadcare.com');

    el.showLogo = false;
    expect(query(el, 'uc-video-logo')).toBeNull();
    expect(el.getAttribute('show-logo')).toBe('false');

    el.setAttribute('show-logo', '');
    expect(query(el, 'uc-video-logo')).not.toBeNull();
  });

  it('renders without the skin when controls="false"', async () => {
    const el = mount(`src="${HLS}" controls="false" preload="none"`);

    expect(query(el, 'video-skin')).toBeNull();
    expect(query(el, 'media-container > hlsjs-video')).not.toBeNull();

    const media = el.media;
    el.controls = true;
    expect(query(el, 'video-skin > hlsjs-video')).toBe(media);
  });

  it('autoplays muted with autoplay="muted"', async () => {
    const el = mount(`src="${HLS}" autoplay="muted"`);

    await nextEvent(el, 'playing');
    expect(el.muted).toBe(true);
    expect(el.paused).toBe(false);
  });

  it('retries muted with autoplay="any" when sound is blocked', async () => {
    const el = mount(`src="${HLS}" preload="none"`);
    await expect.poll(() => customElements.get('hlsjs-video')).toBeDefined();

    const media = el.media as unknown as HTMLMediaElement;
    const play = media.play.bind(media);
    let calls = 0;
    Object.defineProperty(media, 'play', {
      configurable: true,
      value: () => {
        calls++;
        if (!media.muted) {
          return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
        }
        return play();
      },
    });

    el.autoplay = 'any';
    el.src = `${HLS}?any`;

    await nextEvent(el, 'playing');
    expect(calls).toBe(2);
    expect(el.muted).toBe(true);
  });

  it('sizes the host from width and height', () => {
    const el = mount(`width="400" height="50%" preload="none"`);

    expect(el.style.width).toBe('640px');
    el.removeAttribute('style');
    expect(getComputedStyle(el).width).toBe('400px');
    expect(getComputedStyle(el).aspectRatio).toBe('auto');

    el.height = '';
    expect(getComputedStyle(el).height).toBe('225px');
  });

  it('passes lang to the i18n provider', () => {
    const el = mount(`lang="de" preload="none"`);

    expect(query(el, 'media-i18n')?.getAttribute('lang')).toBe('de');
    el.setAttribute('lang', 'ja');
    expect(query(el, 'media-i18n')?.getAttribute('lang')).toBe('ja');
  });

  it('rebuilds the player after being removed and re-added', async () => {
    const el = mount(`src="${HLS}" preload="none"`);
    const first = el.media;

    el.remove();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(el.media).toBeNull();

    document.body.append(el);
    expect(el.media).not.toBeNull();
    expect(el.media).not.toBe(first);
    await expect.poll(() => el.media?.getAttribute('src')).toBe(HLS);
  });

  it('survives a synchronous move', async () => {
    const el = mount(`src="${HLS}" preload="none"`);
    const media = el.media;

    const wrapper = document.createElement('div');
    document.body.append(wrapper);
    wrapper.append(el);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(el.media).toBe(media);
  });
});

describe('loading', () => {
  const mountBelowFold = (attributes = '') => {
    document.body.innerHTML = `<div style="height: 5000px"></div><uc-video style="width: 640px" src="${HLS}" ${attributes}></uc-video>`;
    return document.querySelector('uc-video') as UCVideo;
  };

  afterEach(() => {
    window.scrollTo(0, 0);
  });

  it('defaults to preload="metadata"', async () => {
    const el = mount(`src="${HLS}"`);

    expect(el.media?.getAttribute('preload')).toBe('metadata');
    expect(el.preload).toBe('metadata');
  });

  it('loads nothing until the player nears the viewport', async () => {
    const el = mountBelowFold();

    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(el.media?.hasAttribute('src')).toBe(false);

    el.scrollIntoView();
    await expect.poll(() => el.media?.getAttribute('src')).toBe(HLS);
  });

  it('loads right away with loading="eager"', async () => {
    const el = mountBelowFold('loading="eager"');

    await expect.poll(() => el.media?.getAttribute('src')).toBe(HLS);
  });

  it('loads and plays on play() even when off screen', async () => {
    const el = mountBelowFold('muted');

    const playing = nextEvent(el, 'playing');
    await el.play();
    await playing;
    expect(el.media?.getAttribute('src')).toBe(HLS);
  });

  it('switching to loading="eager" starts loading', async () => {
    const el = mountBelowFold();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(el.media?.hasAttribute('src')).toBe(false);

    el.loading = 'eager';
    await expect.poll(() => el.media?.getAttribute('src')).toBe(HLS);
  });

  it('shows the first frame instead of capturing one without poster-offset', async () => {
    const el = mount(`src="${HLS}"`);

    await nextEvent(el, 'loadedmetadata');
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(player(el)?.hasAttribute('poster')).toBe(false);
  });
});

describe('skins', () => {
  it.each([
    ['neutral', 'video-neutral-skin'],
    ['compat', 'video-compat-skin'],
    ['scaffold', 'video-scaffold-skin'],
  ])('renders and lazily defines the %s skin', async (skin, tagName) => {
    const el = mount(`skin="${skin}" src="${HLS}" preload="none"`);

    expect(query(el, `video-player > ${tagName} > hlsjs-video`)).not.toBeNull();
    expect(query(el, `${tagName} > uc-video-logo`)).not.toBeNull();
    await expect.poll(() => customElements.get(tagName)).toBeDefined();
    await expect.poll(() => query(el, tagName)?.shadowRoot).not.toBeNull();
  });

  it('switches skins at runtime and keeps the media element', async () => {
    const el = mount(`src="${HLS}" preload="none"`);
    const media = el.media;

    el.skin = 'neutral';
    expect(query(el, 'video-neutral-skin > hlsjs-video')).toBe(media);
    expect(query(el, 'video-skin')).toBeNull();
    expect(el.getAttribute('skin')).toBe('neutral');

    el.removeAttribute('skin');
    expect(query(el, 'video-skin > hlsjs-video')).toBe(media);
  });

  it('renders a custom skin by tag name', async () => {
    class MySkin extends HTMLElement {}
    customElements.define('my-test-skin', MySkin);

    const el = mount(`skin="my-test-skin" src="${HLS}" preload="none"`);

    expect(
      query(el, 'video-player > my-test-skin > hlsjs-video'),
    ).not.toBeNull();
  });

  it('falls back to the default skin for an unknown name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount(`skin="fancy" preload="none"`);

    expect(query(el, 'video-skin')).not.toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Unknown skin "fancy"'),
    );
    warn.mockRestore();
  });

  it('ignores the skin while controls are off', () => {
    const el = mount(`skin="neutral" controls="false" preload="none"`);

    expect(query(el, 'media-container > hlsjs-video')).not.toBeNull();
    el.controls = true;
    expect(query(el, 'video-neutral-skin > hlsjs-video')).not.toBeNull();
  });
});

describe('subtitles', () => {
  it('loads <track> children and shows the default one', async () => {
    const el = mount(
      `src="${HLS}" preload="none"`,
      `<track kind="subtitles" src="${EN_VTT}" srclang="en" label="English" default>
       <track kind="captions" src="${DE_SRT}" srclang="de" label="Deutsch">`,
    );

    await expect.poll(() => trackLabels(el)).toEqual(['English', 'Deutsch']);

    const [en, de] = Array.from(el.media?.querySelectorAll('track') ?? []);
    expect(en.srclang).toBe('en');
    expect(de.kind).toBe('captions');
    expect(en.default).toBe(true);
    expect(de.default).toBe(false);

    await expect
      .poll(() =>
        el.store?.textTrackList.map((track: { label: string }) => track.label),
      )
      .toEqual(['English', 'Deutsch']);
  });

  it('converts SRT to WebVTT', async () => {
    const el = mount(
      `src="${HLS}" preload="none"`,
      `<track src="${DE_SRT}" srclang="de" label="Deutsch">`,
    );

    await expect.poll(() => trackLabels(el)).toEqual(['Deutsch']);
    const response = await fetch(el.media?.querySelector('track')?.src ?? '');
    const vtt = await response.text();

    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain('00:00:02.000 --> 00:00:04.250');
  });

  it('appends the tracks property after <track> children and replaces it', async () => {
    const el = mount(
      `src="${HLS}" preload="none"`,
      `<track src="${EN_VTT}" srclang="en" label="English">`,
    );

    el.tracks = [{ src: DE_SRT, srclang: 'de', label: 'Deutsch' }];
    await expect.poll(() => trackLabels(el)).toEqual(['English', 'Deutsch']);

    el.tracks = [{ src: DE_SRT, srclang: 'fr', label: 'Français' }];
    await expect.poll(() => trackLabels(el)).toEqual(['English', 'Français']);

    el.tracks = [];
    await expect.poll(() => trackLabels(el)).toEqual(['English']);
  });

  it('follows added, edited and removed <track> children', async () => {
    const el = mount(`src="${HLS}" preload="none"`);

    const track = document.createElement('track');
    track.src = EN_VTT;
    track.label = 'English';
    el.append(track);
    await expect.poll(() => trackLabels(el)).toEqual(['English']);

    track.label = 'Anglais';
    await expect.poll(() => trackLabels(el)).toEqual(['Anglais']);

    track.remove();
    await expect.poll(() => trackLabels(el)).toEqual([]);
  });

  it('keeps tracks across a uuid change', async () => {
    const el = mount(
      `uuid="a" cdn-cname="https://cdn.example.com" preload="none"`,
      `<track src="${EN_VTT}" srclang="en" label="English">`,
    );
    await expect.poll(() => trackLabels(el)).toEqual(['English']);

    el.uuid = 'b';
    await expect.poll(() => el.media?.getAttribute('src')).toContain('/b/');
    expect(trackLabels(el)).toEqual(['English']);
  });

  it('skips files that are not subtitles', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const el = mount(
      `src="${HLS}" preload="none"`,
      `<track src="${NOT_SUBTITLES}" label="Broken"><track src="${EN_VTT}" label="English">`,
    );

    await expect.poll(() => trackLabels(el)).toEqual(['English']);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('toWebVTT leaves WebVTT alone and strips a BOM', () => {
    expect(toWebVTT('﻿WEBVTT\r\n\r\nx')).toBe('WEBVTT\n\nx');
  });
});
