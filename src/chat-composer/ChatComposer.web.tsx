import { Surface } from '../surface/Surface.web';
import { ComposerAttachmentStrip } from './ComposerAttachmentStrip.web';
import { ComposerIconButton } from './ComposerIconButton.web';
import { SuggestionList } from './SuggestionList.web';
import { createChatComposer } from './create-chat-composer';

export const ChatComposer = createChatComposer({
  Surface,
  ComposerAttachmentStrip,
  ComposerIconButton,
  SuggestionList,
});
