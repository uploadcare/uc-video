// Compile-time checks for the public types; `npm run tsc` fails if these regress.
import type { UCVideo } from '../index';

declare const el: UCVideo;

el.skin = 'neutral';
el.skin = 'my-custom-skin';
// @ts-expect-error not a packaged skin or a custom element name
el.skin = 'fancy';
