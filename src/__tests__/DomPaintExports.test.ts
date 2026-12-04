import { compositeOnto, parseRgba } from '../dom-paints';

it('gives the standalone renderer the colour of a translucent surface over its backdrop', () => {
  const fill = compositeOnto('rgba(40, 100, 80, 0.5)', 'rgb(20, 40, 30)');
  expect(parseRgba(fill)).toEqual({ r: 30, g: 70, b: 55, a: 1 });
});
