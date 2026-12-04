import { Button } from '../button/index.web';
import { Surface } from '../surface/Surface.web';
import { ProgressiveBlur } from '../progressive-blur/ProgressiveBlur.web';
import { createTopToolbar } from './TopToolbarBase';

export const TopToolbar = createTopToolbar({ Button, Surface, ProgressiveBlur });
