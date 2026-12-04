import { Button } from '../button/index.web';
import { Surface } from '../surface/Surface.web';
import { ProgressiveBlur } from '../progressive-blur/ProgressiveBlur.web';
import { createPageHeader } from './PageHeaderBase';

export const PageHeader = createPageHeader({ Button, Surface, ProgressiveBlur });
