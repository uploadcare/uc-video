// The default skin ships in the main bundle; the others load as their own chunks on first use.
import '@videojs/html/video/skin';

export const PACKAGED_SKINS = {
  default: { tagName: 'video-skin', load: () => Promise.resolve() },
  neutral: {
    tagName: 'video-neutral-skin',
    load: () => import('@videojs/html/video/neutral-skin'),
  },
  compat: {
    tagName: 'video-compat-skin',
    load: () => import('@videojs/html/video/compat-skin'),
  },
  scaffold: {
    tagName: 'video-scaffold-skin',
    load: () => import('@videojs/html/video/scaffold-skin'),
  },
} as const;

export type PackagedSkin = keyof typeof PACKAGED_SKINS;

// A valid custom element name: lowercase, starts with a letter, contains a hyphen.
const CUSTOM_ELEMENT_NAME = /^[a-z][a-z0-9._]*-[a-z0-9._-]*$/;

/**
 * The tag name to render for `skin`: a packaged skin name, or the tag name of
 * a skin the page defines itself (for example one ejected from the Video.js registry).
 */
export const resolveSkin = (skin: string): string => {
  // Typed as string: attribute values aren't checked by TypeScript.
  if (skin in PACKAGED_SKINS) {
    const packaged = PACKAGED_SKINS[skin as PackagedSkin];
    packaged.load().catch((error) => {
      console.error(`[uc-video] Failed to load the "${skin}" skin:`, error);
    });
    return packaged.tagName;
  }

  if (CUSTOM_ELEMENT_NAME.test(skin)) return skin;

  console.warn(
    `[uc-video] Unknown skin "${skin}". Use ${Object.keys(PACKAGED_SKINS).join(', ')}, or the tag name of a custom skin element.`,
  );
  return PACKAGED_SKINS.default.tagName;
};
