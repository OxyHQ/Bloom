import { getScreenKeyboardComponents } from '../screen/keyboard-components';
import { createChatViewport } from './ChatViewportBase';

export const ChatViewport = createChatViewport(getScreenKeyboardComponents);
