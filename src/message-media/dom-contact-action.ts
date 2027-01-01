import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import { MESSAGE_MEDIA_CSS, MESSAGE_MEDIA_STYLE_ID, type MessageMediaPaint } from './shared';

/** Paint shared by ContactMessage and its buttons in compiled DOM layouts. */
export function contactActionVariables(
  paint: Pick<MessageMediaPaint, 'wash' | 'washStrong' | 'ring'>,
) {
  return {
    '--bloom-contact-wash': paint.wash,
    '--bloom-contact-hover': paint.washStrong,
    '--bloom-message-media-ring': paint.ring,
  };
}

/** A contact action with Bloom's contact hover and keyboard focus. The caller supplies its content and gestures. */
export function createDOMContactAction(
  paint: Pick<MessageMediaPaint, 'wash' | 'washStrong' | 'ring'>,
): HTMLButtonElement {
  adoptStyleSheet(MESSAGE_MEDIA_STYLE_ID, MESSAGE_MEDIA_CSS);
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.bloomMessageMediaPressable = '';
  button.dataset.bloomContactAction = 'dom';
  for (const [key, value] of Object.entries(contactActionVariables(paint)))
    button.style.setProperty(key, value);
  return button;
}
