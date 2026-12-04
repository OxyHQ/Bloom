import { Button } from '../button/index';
import { Surface } from '../surface/Surface';
import { ProgressiveBlur } from '../progressive-blur/ProgressiveBlur';
import { createTopToolbar } from './TopToolbarBase';

export const TopToolbar = createTopToolbar({ Button, Surface, ProgressiveBlur });
