import { loadSliders } from '../src/controls/slider-hosts';
import { SLIDER_CASES } from './slider.cases';
import { describeWebParity } from './support/web';

// The web loads Bloom's sliders with the first one drawn (controls/slider-hosts.web.tsx):
// loaded first, a slider draws at once, as the page's second slider does.
beforeAll(() => loadSliders());

describeWebParity('Sliders', SLIDER_CASES);
