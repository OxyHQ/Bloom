import { ScrollBar } from '../layout/ScrollBar.web';
import { Tabs, TabsTrigger } from '../tabs';
import { TextField, TextFieldInput } from '../text-field';
import { Surface } from '../surface/index.web';
import { Button } from '../button/index.web';
import { createEmojiPicker } from './create-emoji-picker';

export const EmojiPicker = createEmojiPicker({
  Surface,
  Button,
  Tabs,
  TabsTrigger,
  TextField,
  TextFieldInput,
  ScrollBar,
});
