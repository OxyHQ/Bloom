import { render } from '@testing-library/react-native';
import { Path } from 'react-native-svg';
import { TraceMark, type TraceDrawing } from '../loading';
import { TRACE_DRAW_MS, TRACE_FINISH_MS, traceFrame, traceSegment } from '../loading/trace-frame';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

jest.mock('../hooks/use-prefers-reduced-motion', () => ({
  usePrefersReducedMotion: jest.fn(() => false),
}));

const drawing: TraceDrawing = {
  viewBox: '0 0 16 16',
  outline: 'M0 0 L16 0 L16 16 Z',
  strokeWidth: 2,
  strokes: [
    { path: 'M2 2 L10 2', length: 8 },
    { path: 'M14 2 L14 4', length: 2 },
  ],
};
const props = { drawing, size: 30, color: '#123456', accentColor: '#789abc' };

it('uses the same silhouette at rest and after every completion', () => {
  const idle = traceFrame(0, -1, -1, false);
  expect(idle).toMatchObject({ scale: 1, mark: 1, track: 0, halo: 0 });
  expect(traceFrame(-1, -1, -1, false)).toEqual(idle);
  expect(traceFrame(0, -1, TRACE_FINISH_MS, false)).toEqual(idle);
  const screen = render(<TraceMark {...props} refreshing={false} />);
  const layers = screen.UNSAFE_getAllByType(Path);
  expect(layers[0]?.props.stroke).toBe(props.accentColor);
  expect(layers[layers.length - 1]?.props).toMatchObject({ d: drawing.outline, fill: props.color });
  screen.rerender(<TraceMark {...props} refreshing />);
  screen.rerender(<TraceMark {...props} refreshing={false} />);
  expect(screen.UNSAFE_getAllByType(Path)).toEqual(layers);
  screen.unmount();
});

it('clamps an interrupted pull and moves the ink during loading', () => {
  expect(traceFrame(1.4, -1, -1, false).scale).toBe(1.25);
  const frame = traceFrame(0, 0.5, -1, false);
  expect(frame.mark).toBe(0);
  expect(frame.end - frame.start).toBeCloseTo(0.16);
  expect(traceFrame(0, 0.7, -1, false).start).toBeGreaterThan(frame.start);
  expect(traceFrame(0, -1, TRACE_DRAW_MS / 2, false).end).toBeCloseTo(0.875);
  expect(traceFrame(0, -1, TRACE_DRAW_MS + 120, false)).toMatchObject({ mark: 1, halo: 1 });
});

it('keeps separate strokes disconnected when the dash crosses the pen lift', () => {
  expect(traceSegment(7, 9, 0, 8)).toEqual({
    strokeOpacity: 1,
    strokeDashoffset: -7,
    strokeDasharray: [1, 16],
  });
  expect(traceSegment(7, 9, 8, 2)).toMatchObject({ strokeOpacity: 1, strokeDasharray: [1, 4] });
  expect(traceSegment(0, 7, 8, 2).strokeOpacity).toBe(0);
  expect(traceSegment(9, 10, 0, 8).strokeOpacity).toBe(0);
});

it('uses stationary artwork when reduced motion is on, including a live change', () => {
  const first = traceFrame(0, 0.15, -1, true);
  expect(first).toEqual(traceFrame(1, 0.9, -1, true));
  expect(first).toMatchObject({ scale: 1, start: 0, end: 0 });
  expect(traceFrame(0, -1, TRACE_DRAW_MS, true)).toMatchObject({ mark: 1, scale: 1 });
  const screen = render(<TraceMark {...props} refreshing />);
  jest.mocked(usePrefersReducedMotion).mockReturnValue(true);
  screen.rerender(<TraceMark {...props} refreshing />);
  screen.unmount();
  jest.mocked(usePrefersReducedMotion).mockReturnValue(false);
});
