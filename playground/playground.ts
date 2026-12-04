import '../v1/index';
import {
  FORWARDED_MEDIA_EVENTS,
  PACKAGED_SKINS,
  type UCVideo,
} from '../v1/index';

const FIXTURES = '/v1/test/fixtures';
const DEMO_UUID = '7f575ee8-e8b1-46dc-8861-cfc9d114e949';

// ---------------------------------------------------------------------------
// What can be configured
// ---------------------------------------------------------------------------

type Control =
  | { attr: string; type: 'text'; placeholder?: string }
  | { attr: string; type: 'select'; options: string[]; defaultLabel: string }
  /** Checked means the attribute is present (`""`). */
  | { attr: string; type: 'flag' }
  /** On by default: unchecking writes `="false"`, as `<uc-video>` expects. */
  | { attr: string; type: 'on-by-default' };

const GROUPS: { title: string; controls: Control[] }[] = [
  {
    title: 'Source',
    controls: [
      { attr: 'uuid', type: 'text', placeholder: 'Uploadcare file UUID' },
      { attr: 'pubkey', type: 'text', placeholder: 'derives *.ucarecd.net' },
      { attr: 'cdn-cname', type: 'text', placeholder: 'https://…ucarecd.net' },
      {
        attr: 'src',
        type: 'text',
        placeholder: 'manifest URL, overrides uuid',
      },
      {
        attr: 'codec',
        type: 'select',
        options: ['h264', 'h265'],
        defaultLabel: 'auto',
      },
    ],
  },
  {
    title: 'Look',
    controls: [
      {
        attr: 'skin',
        type: 'select',
        options: Object.keys(PACKAGED_SKINS).filter((s) => s !== 'default'),
        defaultLabel: 'default',
      },
      { attr: 'controls', type: 'on-by-default' },
      { attr: 'show-logo', type: 'on-by-default' },
      { attr: 'poster', type: 'text', placeholder: 'image URL' },
      { attr: 'poster-offset', type: 'text', placeholder: '1:30 · 90s · 25%' },
      { attr: 'no-cover', type: 'flag' },
      {
        attr: 'lang',
        type: 'select',
        options: ['en', 'de', 'fr', 'es', 'ja', 'uk', 'ar', 'he'],
        defaultLabel: 'page language',
      },
      { attr: 'width', type: 'text', placeholder: '640 · 100% · 40rem' },
      { attr: 'height', type: 'text', placeholder: 'sets both → no 16:9' },
    ],
  },
  {
    title: 'Playback',
    controls: [
      {
        attr: 'autoplay',
        type: 'select',
        options: ['true', 'muted', 'play', 'any'],
        defaultLabel: 'off',
      },
      { attr: 'muted', type: 'flag' },
      { attr: 'loop', type: 'flag' },
      { attr: 'playsinline', type: 'flag' },
      { attr: 'disablepictureinpicture', type: 'flag' },
      { attr: 'disableremoteplayback', type: 'flag' },
    ],
  },
  {
    title: 'Loading',
    controls: [
      {
        attr: 'loading',
        type: 'select',
        options: ['eager'],
        defaultLabel: 'lazy',
      },
      {
        attr: 'preload',
        type: 'select',
        options: ['none', 'auto'],
        defaultLabel: 'metadata',
      },
      {
        attr: 'crossorigin',
        type: 'select',
        options: ['use-credentials'],
        defaultLabel: 'anonymous',
      },
      {
        attr: 'auto-tracks',
        type: 'select',
        options: ['none'],
        defaultLabel: 'auto',
      },
    ],
  },
];

const CONTROLS = GROUPS.flatMap((group) => group.controls);

const PRESETS: {
  label: string;
  title: string;
  set: Record<string, string | null>;
}[] = [
  {
    label: 'HLS fixture',
    title: 'Local 3-rendition stream, works offline',
    set: { src: `${FIXTURES}/hls/master.m3u8`, uuid: null },
  },
  {
    label: 'H.264 + H.265',
    title: 'Local ladder in both codecs, for the codec attribute',
    set: { src: `${FIXTURES}/hls/both-codecs.m3u8`, uuid: null },
  },
  {
    label: 'Uploadcare file',
    title: 'A real file from the CDN, with a generated cover (needs network)',
    set: { uuid: DEMO_UUID, src: null },
  },
  {
    label: 'Broken source',
    title: 'A 404 manifest, to see the error event',
    set: { src: '/does-not-exist.m3u8', uuid: null },
  },
];

const TRACKS = [
  {
    id: 'en',
    label: 'English (WebVTT, default)',
    attrs: {
      src: `${FIXTURES}/subtitles/en.vtt`,
      kind: 'subtitles',
      srclang: 'en',
      label: 'English',
      default: '',
    },
  },
  {
    id: 'de',
    label: 'Deutsch (SRT)',
    attrs: {
      src: `${FIXTURES}/subtitles/de.srt`,
      kind: 'subtitles',
      srclang: 'de',
      label: 'Deutsch',
    },
  },
  {
    id: 'storyboard',
    label: 'Storyboard (time-slider previews)',
    attrs: {
      src: `${FIXTURES}/storyboard/storyboard.vtt`,
      kind: 'metadata',
      label: 'thumbnails',
    },
  },
];

// ---------------------------------------------------------------------------
// State, kept in the URL hash
// ---------------------------------------------------------------------------

type State = { attrs: Map<string, string>; tracks: Set<string> };

const DEFAULT_HASH = `src=${encodeURIComponent(`${FIXTURES}/hls/master.m3u8`)}&tracks=en,storyboard`;

const readState = (): State => {
  const params = new URLSearchParams(location.hash.slice(1) || DEFAULT_HASH);
  const tracks = new Set(
    (params.get('tracks') ?? '').split(',').filter(Boolean),
  );
  params.delete('tracks');
  return { attrs: new Map(params), tracks };
};

const state = readState();

const writeHash = () => {
  const params = new URLSearchParams([...state.attrs]);
  if (state.tracks.size) params.set('tracks', [...state.tracks].join(','));
  history.replaceState(null, '', `#${params.toString()}`);
};

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

const $ = <T extends HTMLElement>(selector: string) =>
  document.querySelector(selector) as T;

/** `document.createElement` with properties and children. */
const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const el: HTMLElement = document.createElement(tag);
  Object.assign(el, props);
  el.append(...children);
  return el as HTMLElementTagNameMap[K];
};

const stage = $<HTMLDivElement>('#stage');
const log = $<HTMLOListElement>('#log');
const snippet = $<HTMLPreElement>('#snippet');
const stateList = $<HTMLDListElement>('#state');
const quality = $<HTMLSelectElement>('#quality');

let player: UCVideo | null = null;

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

const form = $<HTMLFormElement>('#attributes');
const inputs = new Map<string, HTMLInputElement | HTMLSelectElement>();

const renderControls = () => {
  for (const group of GROUPS) {
    const fieldset = h(
      'fieldset',
      {},
      h('legend', { textContent: group.title }),
    );
    for (const control of group.controls) {
      const value = state.attrs.get(control.attr);
      if (control.type === 'flag' || control.type === 'on-by-default') {
        const input = h('input', {
          type: 'checkbox',
          name: control.attr,
          checked:
            control.type === 'flag' ? value !== undefined : value !== 'false',
        });
        inputs.set(control.attr, input);
        fieldset.append(
          h('label', { className: 'check' }, input, control.attr),
        );
      } else if (control.type === 'select') {
        const select = h(
          'select',
          { name: control.attr },
          h('option', { value: '', textContent: `(${control.defaultLabel})` }),
          ...control.options.map((option) =>
            h('option', { value: option, textContent: option }),
          ),
        );
        select.value = value ?? '';
        inputs.set(control.attr, select);
        fieldset.append(
          h(
            'label',
            { className: 'field' },
            h('span', { textContent: control.attr }),
            select,
          ),
        );
      } else {
        const input = h('input', {
          type: 'text',
          name: control.attr,
          value: value ?? '',
          placeholder: control.placeholder ?? '',
          spellcheck: false,
        });
        inputs.set(control.attr, input);
        fieldset.append(
          h(
            'label',
            { className: 'field' },
            h('span', { textContent: control.attr }),
            input,
          ),
        );
      }
    }
    form.append(fieldset);
  }
  syncInputs();
};

/** The attribute value a control stands for, or `null` to remove it. */
const controlValue = (control: Control): string | null => {
  const input = inputs.get(control.attr);
  if (!input) return null;
  if (control.type === 'flag')
    return (input as HTMLInputElement).checked ? '' : null;
  if (control.type === 'on-by-default')
    return (input as HTMLInputElement).checked ? null : 'false';
  if (control.type === 'select' && input.value === 'true') return '';
  return input.value.trim() || null;
};

const setAttr = (attr: string, value: string | null) => {
  if (value === null) state.attrs.delete(attr);
  else state.attrs.set(attr, value);
  if (!player) return;
  if (value === null) player.removeAttribute(attr);
  else player.setAttribute(attr, value);
};

const syncInputs = () => {
  for (const control of CONTROLS) {
    const input = inputs.get(control.attr);
    const value = state.attrs.get(control.attr);
    if (!input) continue;
    if (control.type === 'flag')
      (input as HTMLInputElement).checked = value !== undefined;
    else if (control.type === 'on-by-default')
      (input as HTMLInputElement).checked = value !== 'false';
    else
      input.value =
        control.type === 'select' && value === '' ? 'true' : (value ?? '');
  }
};

const onControlChange = (event: Event) => {
  const name = (event.target as HTMLInputElement).name;
  const control = CONTROLS.find((c) => c.attr === name);
  if (!control) return;
  setAttr(control.attr, controlValue(control));
  writeHash();
  renderSnippet();
};

form.addEventListener('change', onControlChange);
// Text fields apply as you type, after a short pause.
let typing: ReturnType<typeof setTimeout> | undefined;
form.addEventListener('input', (event) => {
  if ((event.target as HTMLInputElement).type !== 'text') return;
  clearTimeout(typing);
  typing = setTimeout(() => onControlChange(event), 400);
});

const renderPresets = () => {
  const presets = $<HTMLDivElement>('#presets');
  for (const preset of PRESETS) {
    const button = h('button', {
      type: 'button',
      textContent: preset.label,
      title: preset.title,
    });
    button.addEventListener('click', () => {
      for (const [attr, value] of Object.entries(preset.set))
        setAttr(attr, value);
      syncInputs();
      writeHash();
      renderSnippet();
      note('preset', preset.label);
    });
    presets.append(button);
  }
};

const renderTrackControls = () => {
  const container = $<HTMLDivElement>('#tracks');
  for (const track of TRACKS) {
    const input = h('input', {
      type: 'checkbox',
      checked: state.tracks.has(track.id),
    });
    input.addEventListener('change', () => {
      if (input.checked) state.tracks.add(track.id);
      else state.tracks.delete(track.id);
      if (player) applyTracks(player);
      writeHash();
      renderSnippet();
    });
    container.append(h('label', { className: 'check' }, input, track.label));
  }
};

const applyTracks = (el: UCVideo) => {
  for (const existing of el.querySelectorAll(':scope > track'))
    existing.remove();
  for (const track of TRACKS) {
    if (!state.tracks.has(track.id)) continue;
    const child = document.createElement('track');
    for (const [name, value] of Object.entries(track.attrs))
      child.setAttribute(name, value);
    el.append(child);
  }
};

// ---------------------------------------------------------------------------
// The player
// ---------------------------------------------------------------------------

let listeners: AbortController | null = null;

const bind = (el: UCVideo) => {
  listeners?.abort();
  listeners = new AbortController();
  const { signal } = listeners;
  const custom = ['qualitychange', 'uuidchange', 'fullscreenchange'];
  for (const type of [...FORWARDED_MEDIA_EVENTS, ...custom]) {
    el.addEventListener(
      type,
      (event) => {
        if (
          type === 'timeupdate' &&
          !$<HTMLInputElement>('#log-timeupdate').checked
        )
          return;
        const kind =
          type === 'error'
            ? 'error'
            : custom.includes(type)
              ? 'custom'
              : 'media';
        addLog(type, describe(event), kind);
      },
      { signal },
    );
  }
};

const createPlayer = () => {
  const el = document.createElement('uc-video');
  for (const [attr, value] of state.attrs) el.setAttribute(attr, value);
  applyTracks(el);
  return el;
};

const mount = (el: UCVideo) => {
  player = el;
  bind(el);
  stage.replaceChildren(el);
  renderSnippet();
};

// ---------------------------------------------------------------------------
// API and lifecycle buttons
// ---------------------------------------------------------------------------

document.addEventListener('click', async (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (!button) return;
  const el = player;

  if (button.dataset.api && el) {
    try {
      switch (button.dataset.api) {
        case 'play':
          await el.play();
          break;
        case 'pause':
          el.pause();
          break;
        case 'back':
          el.currentTime = Math.max(0, el.currentTime - 5);
          break;
        case 'forward':
          el.currentTime += 5;
          break;
        case 'mute':
          el.muted = !el.muted;
          break;
      }
    } catch (error) {
      addLog(`${button.dataset.api}() rejected`, String(error), 'error');
    }
  }

  switch (button.dataset.life) {
    case 'recreate':
      mount(createPlayer());
      note('lifecycle', 'new element from the current attributes');
      break;
    case 'move':
      if (el) {
        el.remove();
        stage.append(el);
        note('lifecycle', 'removed and inserted in the same task');
      }
      break;
    case 'frame':
      if (el) {
        el.remove();
        requestAnimationFrame(() => {
          stage.append(el);
          note('lifecycle', 're-inserted one frame later');
        });
      }
      break;
    case 'html':
      if (el) {
        stage.innerHTML = el.outerHTML;
        mount(stage.firstElementChild as UCVideo);
        note('lifecycle', 'replaced with a copy parsed from outerHTML');
      }
      break;
    case 'toggle':
      if (el?.isConnected) {
        el.remove();
        note('lifecycle', 'removed');
      } else if (el) {
        stage.append(el);
        note('lifecycle', 'added back');
      }
      break;
  }
});

$<HTMLInputElement>('#volume').addEventListener('input', (event) => {
  if (player) player.volume = Number((event.target as HTMLInputElement).value);
});

quality.addEventListener('change', () => {
  const store = player?.store;
  if (!store) return;
  if (quality.value === 'auto') {
    // Video.js has no "auto" action yet; hls.js does.
    const engine = (
      player?.media as unknown as { engine?: { currentLevel: number } } | null
    )?.engine;
    if (engine) engine.currentLevel = -1;
  } else {
    store.selectVideoRendition(quality.value);
  }
});

$<HTMLInputElement>('#spacer').addEventListener('change', (event) => {
  $<HTMLDivElement>('#spacer-block').hidden = !(
    event.target as HTMLInputElement
  ).checked;
});

const theme = () => {
  stage.style.setProperty(
    '--media-accent-color',
    $<HTMLInputElement>('#accent').value,
  );
  stage.style.setProperty(
    '--media-border-radius',
    `${$<HTMLInputElement>('#radius').value}px`,
  );
};
$<HTMLInputElement>('#accent').addEventListener('input', theme);
$<HTMLInputElement>('#radius').addEventListener('input', theme);

$<HTMLButtonElement>('#clear').addEventListener('click', () =>
  log.replaceChildren(),
);

$<HTMLButtonElement>('#copy').addEventListener('click', async (event) => {
  const button = event.currentTarget as HTMLButtonElement;
  try {
    await navigator.clipboard.writeText(snippet.textContent ?? '');
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Copy failed';
  }
  setTimeout(() => {
    button.textContent = 'Copy';
  }, 1200);
});

// ---------------------------------------------------------------------------
// Output: markup, state, events
// ---------------------------------------------------------------------------

/** `name="value"`, or a bare `name` for empty values, like hand-written HTML. */
const attributeList = (el: Element) =>
  [...el.attributes].map(({ name, value }) =>
    value === '' ? name : `${name}="${value}"`,
  );

const renderSnippet = () => {
  if (!player) {
    snippet.textContent = '';
    return;
  }
  const attrs = attributeList(player);
  const open =
    attrs.length > 2
      ? `<uc-video\n  ${attrs.join('\n  ')}\n>`
      : `<uc-video${attrs.map((a) => ` ${a}`).join('')}>`;
  const tracks = [...player.querySelectorAll(':scope > track')].map(
    (track) =>
      `  <track${attributeList(track)
        .map((a) => ` ${a}`)
        .join('')}>`,
  );
  snippet.textContent = tracks.length
    ? `${open}\n${tracks.join('\n')}\n</uc-video>`
    : `${open}</uc-video>`;
};

const formatTime = (seconds: number) =>
  Number.isFinite(seconds)
    ? `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`
    : '–';

type Rendition = {
  id: string;
  height?: number;
  bitrate?: number;
  codec?: string;
};

const renditionLabel = (
  rendition:
    | { height?: number; bitrate?: number; codec?: string }
    | null
    | undefined,
) =>
  rendition
    ? `${rendition.height ?? '?'}p · ${Math.round((rendition.bitrate ?? 0) / 1000)} kbps · ${rendition.codec ?? '?'}`
    : '–';

let renditionsKey = '';

const renderState = () => {
  const el = player;
  const media = el?.media as unknown as HTMLMediaElement | null;
  const store = el?.store;
  const rows: [string, string][] = [
    ['connected', String(el?.isConnected ?? false)],
    ['engine loaded', String(Boolean(customElements.get('hlsjs-video')))],
    ['paused', String(el?.paused ?? '–')],
    [
      'time',
      el ? `${formatTime(el.currentTime)} / ${formatTime(el.duration)}` : '–',
    ],
    ['muted · volume', el ? `${el.muted} · ${el.volume.toFixed(2)}` : '–'],
    ['readyState', String(media?.readyState ?? '–')],
    ['rendition', renditionLabel(store?.activeVideoRendition)],
    ['renditions', String(store?.videoRenditionList.length ?? 0)],
    ['fullscreen', String(store?.isFullscreen ?? false)],
    [
      'skin element',
      el?.shadowRoot?.querySelector('video-player > *')?.localName ?? '–',
    ],
  ];
  stateList.replaceChildren(
    ...rows.flatMap(([term, value]) => [
      h('dt', { textContent: term }),
      h('dd', { textContent: value }),
    ]),
  );

  const list: Rendition[] = store?.videoRenditionList ?? [];
  const key = list.map((r) => r.id).join();
  if (key !== renditionsKey) {
    renditionsKey = key;
    quality.replaceChildren(
      h('option', { value: 'auto', textContent: 'auto' }),
      ...list.map((r) =>
        h('option', { value: r.id, textContent: renditionLabel(r) }),
      ),
    );
  }
};

setInterval(renderState, 250);

/** Event details, short enough to read: hls.js errors carry whole responses. */
const describe = (event: Event) => {
  const detail = (event as CustomEvent).detail;
  if (detail === undefined || detail === null) return '';
  if (detail.rendition) return renditionLabel(detail.rendition);
  if (detail.error) {
    const { code, message, context } = detail.error;
    return [code && `code ${code}`, context, message]
      .filter(Boolean)
      .join(' · ');
  }
  const text = JSON.stringify(detail, (_key, value) =>
    typeof value === 'string' && value.length > 80
      ? `${value.slice(0, 80)}…`
      : value,
  );
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
};

const started = performance.now();

const addLog = (
  name: string,
  detail: string,
  kind: 'media' | 'custom' | 'error' | 'life',
) => {
  const seconds = ((performance.now() - started) / 1000).toFixed(2);
  const item = h(
    'li',
    {},
    h('time', { textContent: `${seconds}s` }),
    h('span', { className: 'name', textContent: name }),
    h('span', { className: 'detail', textContent: detail }),
  );
  item.dataset.kind = kind;
  log.prepend(item);
  while (log.children.length > 300) log.lastElementChild?.remove();
};

const note = (name: string, detail: string) => addLog(name, detail, 'life');

// ---------------------------------------------------------------------------

renderControls();
renderPresets();
renderTrackControls();
theme();
writeHash();
mount(createPlayer());
