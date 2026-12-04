export type PosterOffset =
  | { kind: 'absolute'; seconds: number }
  | { kind: 'relative'; ratio: number };

const SECONDS = /^(\d+(?:\.\d+)?)s?$/;
const PERCENT = /^(\d+(?:\.\d+)?)%$/;
const CLOCK_PART = /^\d+$/;
const CLOCK_SECONDS = /^\d+(?:\.\d+)?$/;

const parseClock = (value: string): number | null => {
  const parts = value.split(':');
  if (parts.length < 2 || parts.length > 3) return null;

  const last = parts.pop() as string;
  if (!CLOCK_SECONDS.test(last) || !parts.every((p) => CLOCK_PART.test(p))) {
    return null;
  }

  const seconds = Number(last);
  const [first, second] = parts.map(Number);
  // Only the leading part may reach 60 or more.
  if (seconds >= 60) return null;
  if (parts.length === 2) {
    if (second >= 60) return null;
    return first * 3600 + second * 60 + seconds;
  }
  return first * 60 + seconds;
};

/**
 * Parses `poster-offset`: a clock time (`1:30`, `1:02:03`, `00:01:23.5`),
 * seconds (`90`, `90s`, `3.5`) or a share of the duration (`25%`).
 * Returns `null` for an empty value and `'invalid'` for anything else.
 */
export const parsePosterOffset = (
  input: string | number | null | undefined,
): PosterOffset | null | 'invalid' => {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    return Number.isFinite(input) && input >= 0
      ? { kind: 'absolute', seconds: input }
      : 'invalid';
  }

  const value = input.trim();
  if (!value) return null;

  const percent = PERCENT.exec(value);
  if (percent) {
    const ratio = Number(percent[1]) / 100;
    return ratio <= 1 ? { kind: 'relative', ratio } : 'invalid';
  }

  const seconds = SECONDS.exec(value);
  if (seconds) return { kind: 'absolute', seconds: Number(seconds[1]) };

  const clock = parseClock(value);
  return clock === null ? 'invalid' : { kind: 'absolute', seconds: clock };
};

const round1 = (value: number) => Math.round(value * 10) / 10;

/**
 * How far before the end the latest frame is taken. HLS playlists round segment
 * durations up (an Uploadcare stream listed at 283.0 s ends at 281.9 s), and
 * videoframe answers 400 past the real end.
 */
export const END_MARGIN_SECONDS = 1.5;

/**
 * The frame time in seconds, rounded to 0.1 s and kept at least
 * `END_MARGIN_SECONDS` before the end when the duration is known. `undefined`
 * when a relative offset has no duration to resolve against.
 */
export const resolveOffsetSeconds = (
  offset: PosterOffset,
  duration?: number,
): number | undefined => {
  const known = duration !== undefined && Number.isFinite(duration);

  let seconds: number;
  if (offset.kind === 'relative') {
    if (!known) return undefined;
    seconds = offset.ratio * (duration as number);
  } else {
    seconds = offset.seconds;
  }

  if (known) {
    const last = Math.max(
      0,
      Math.floor(((duration as number) - END_MARGIN_SECONDS) * 10) / 10,
    );
    seconds = Math.min(seconds, last);
  }
  return Math.max(0, round1(seconds));
};
