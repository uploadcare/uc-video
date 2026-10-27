import {
  PlayerController,
  type PropertyValues,
  playerContext,
  selectControls,
  UIElement,
} from '@videojs/html';
import { LOGO_URL } from '../shared/analytics';

/** Uploadcare watermark; a child of the skin, so it goes fullscreen with the video. */
export class UCVideoLogoElement extends UIElement {
  static tagName = 'uc-video-logo';

  readonly #controls = new PlayerController(
    this,
    playerContext,
    selectControls,
  );

  connectedCallback() {
    super.connectedCallback();

    if (!this.firstChild) {
      const link = document.createElement('a');
      link.href = LOGO_URL;
      link.target = '_blank';
      link.rel = 'noopener';
      link.setAttribute('aria-label', 'Powered by Uploadcare');
      this.append(link);
    }
  }

  update(changed: PropertyValues) {
    super.update(changed);
    // Follows the controls so the mark doesn't sit over the video during playback.
    this.toggleAttribute(
      'data-visible',
      this.#controls.value?.controlsVisible ?? true,
    );
  }
}

if (!customElements.get(UCVideoLogoElement.tagName)) {
  customElements.define(UCVideoLogoElement.tagName, UCVideoLogoElement);
}
