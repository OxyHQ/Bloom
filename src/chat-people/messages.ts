import type { StoryStickerLabels } from './story-sticker-types';
import { defineMessages, type MessageCatalog } from '../locale/messages';
import { plural } from '../locale/plural';
import type { MemberRoleLabels, NewGroupFormLabels, StoryViewerLabels } from './types';

/**
 * Every fixed string the chat-people family draws or announces, in each Bloom
 * language. A caller's `labels` / `*Label` / `format*Label` prop still wins
 * over any entry here.
 */
export interface ChatPeopleMessages {
  /** `NewGroupForm`. */
  newGroup: NewGroupFormLabels;
  /** Role badge labels and member commands. */
  member: MemberRoleLabels;
  /** `StoryViewer` and `StoryProgressBars`. `progress` takes a ZERO-based index. */
  story: Required<StoryViewerLabels>;
  sticker: Omit<StoryStickerLabels, 'react' | 'send' | 'responses' | 'participants'> & {
    responses: string;
    participants: string;
    left: string;
    right: string;
    up: string;
    down: string;
    larger: string;
    smaller: string;
    turnLeft: string;
    turnRight: string;
  };
  /** Member search placeholder. */
  searchMembers: string;
  /** The list alphabet index: "Jump to K". */
  jumpTo: (letter: string) => string;
  /** The person action button, its done mark, and the button's name about one person. */
  add: string;
  added: string;
  actionOn: (action: string, name: string) => string;
}

export const CHAT_PEOPLE_MESSAGES: MessageCatalog<ChatPeopleMessages> =
  defineMessages<ChatPeopleMessages>('CHAT_PEOPLE_MESSAGES', {
    newGroup: {
      photo: 'Choose a group photo',
      name: 'Group name',
      namePlaceholder: 'Name this group',
      description: 'Description',
      descriptionPlaceholder: 'What is this group for?',
      members: (n) => plural('en', n, { one: '{n} member', other: '{n} members' }),
      addMembers: 'Add members',
      remove: (name) => `Remove ${name}`,
    },
    member: {
      owner: 'Owner',
      admin: 'Admin',
      promote: 'Promote to admin',
      restrict: 'Restrict',
      remove: 'Remove from group',
      actions: (name) => `Actions for ${name}`,
    },
    story: {
      like: 'Like story',
      unlike: 'Unlike story',
      viewers: 'Viewers',
      pause: 'Pause story',
      resume: 'Resume story',
      reactionPicker: 'Quick reactions',
      close: 'Close story',
      previous: 'Previous story',
      next: 'Next story',
      mute: 'Mute story',
      unmute: 'Unmute story',
      more: 'Story options',
      replyPlaceholder: 'Reply…',
      send: 'Send reply',
      progress: (index, count) => `Story ${index + 1} of ${count}`,
      react: (emoji) => `React with ${emoji}`,
    },
    sticker: {
      poll: 'Poll',
      question: 'Ask me a question',
      slider: 'Emoji slider',
      countdown: 'Countdown',
      ended: 'Countdown ended',
      remind: 'Remind me',
      unremind: 'Cancel reminder',
      answerSent: 'Answer sent',
      addYours: 'Add yours',
      responses: 'Responses',
      days: 'days',
      hours: 'hours',
      minutes: 'minutes',
      reveal: 'Message to reveal',
      develop: 'Hold to reveal',
      shake: 'Shake or hold to reveal',
      answer: 'Type something…',
      participants: 'Participants',
      left: 'Move left',
      right: 'Move right',
      up: 'Move up',
      down: 'Move down',
      larger: 'Enlarge',
      smaller: 'Shrink',
      turnLeft: 'Rotate left',
      turnRight: 'Rotate right',
      average: (value) => `Average ${value}`,
    },
    searchMembers: 'Search members',
    jumpTo: (letter) => `Jump to ${letter}`,
    add: 'Add',
    added: 'Added',
    actionOn: (action, name) => `${action} ${name}`,
  });
