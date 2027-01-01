/** @jest-environment jsdom */
import { createDOMContactAction } from '../message-media';
import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import { MESSAGE_MEDIA_CSS, MESSAGE_MEDIA_STYLE_ID } from '../message-media/shared';
jest.mock('../styles/adopt-style-sheet', () => ({ adoptStyleSheet: jest.fn() }));

it('shares the contact focus and hover sheet and leaves the button available to its caller', () => {
  const button = createDOMContactAction({ wash: 'white', washStrong: 'silver', ring: 'navy' });
  expect(adoptStyleSheet).toHaveBeenCalledWith(MESSAGE_MEDIA_STYLE_ID, MESSAGE_MEDIA_CSS);
  expect(button.type).toBe('button');
  expect(button.hasAttribute('data-bloom-message-media-pressable')).toBe(true);
  expect(button.dataset.bloomContactAction).toBe('dom');
  expect(button.style.getPropertyValue('--bloom-contact-hover')).toBe('silver');
  const call = jest.fn();
  button.addEventListener('click', call);
  button.click();
  expect(call).toHaveBeenCalledTimes(1);
});
