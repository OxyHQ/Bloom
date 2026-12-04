import { Button } from '../button/index';
import { Surface } from '../surface/Surface';
import { ProgressiveBlur } from '../progressive-blur/ProgressiveBlur';
import { createPageHeader } from './PageHeaderBase';

export const PageHeader = createPageHeader({ Button, Surface, ProgressiveBlur });
