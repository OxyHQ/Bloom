import { TagField } from '@oxy.so/bloom/tag-field';

import { ENUMS } from '../src/generated/spec-enums.generated';
import * as L from '../src/__tests__/support/language.generated';
import { toElement } from '../src/render';
import type { ParityCase } from './support/cases';

const set = () => {};
const lower = (raw: string) => raw.toLowerCase();
const TAGS = ['design', 'react'];
const SUGGESTIONS = ['design', 'docs', { value: 'dev', label: 'Development', meta: '12' }];

export const TAG_FIELD_CASES: readonly ParityCase[] = [
  {
    name: 'a tag field',
    language: () => toElement(L.TagField([TAGS, set], 'Topics')),
    bloom: () => <TagField value={TAGS} onChange={set} label="Topics" />,
  },
  ...ENUMS.controlSize
    .filter((size) => size !== 'xl')
    .map((size) => ({
      name: `a ${size} tag field`,
      language: () =>
        toElement(L.TagField([TAGS, set]).size(size).placeholder('Add a topic').label('Topics')),
      bloom: () => (
        <TagField
          value={TAGS}
          onChange={set}
          size={size}
          placeholder="Add a topic"
          accessibilityLabel="Topics"
        />
      ),
    })),
  ...ENUMS.accentTone.map((tone) => ({
    name: `${tone} chips`,
    language: () => toElement(L.TagField([TAGS, set], 'Topics').tint(tone)),
    bloom: () => <TagField value={TAGS} onChange={set} label="Topics" tone={tone} />,
  })),
  {
    name: 'suggestions, a ceiling, a query of its own, invalid',
    language: () =>
      toElement(
        L.TagField([TAGS, set], 'Topics')
          .tagSuggestions(SUGGESTIONS, 3)
          .allowsCreate(false)
          .max(3)
          .onMaxReached(set)
          .normalize(lower)
          .query(['de', set])
          .invalid()
          .labels({ suggestions: 'Ideas' })
          .testID('topics'),
      ),
    bloom: () => (
      <TagField
        value={TAGS}
        onChange={set}
        label="Topics"
        suggestions={SUGGESTIONS}
        maxSuggestions={3}
        allowCreate={false}
        max={3}
        onMaxReached={set}
        normalize={lower}
        inputValue="de"
        onInputValueChange={set}
        invalid
        labels={{ suggestions: 'Ideas' }}
        testID="topics"
      />
    ),
  },
  {
    name: 'a disabled tag field',
    language: () => toElement(L.TagField([TAGS, set], 'Topics').disabled()),
    bloom: () => <TagField value={TAGS} onChange={set} label="Topics" disabled />,
  },
];
