import { memo, useEffect, useRef } from 'react';
import {
  CAP,
  ORBIT,
  RADIUS,
  RAIL,
  REST,
  RESIZE,
  SPECTRUM,
  orbitAngle,
  type SpectrumProps,
} from './motion';

const stops = (field: typeof CAP) =>
  field.map(({ opacity, offset }) => `rgba(0,0,0,${opacity}) ${offset * 100}%`).join(',');
const cap = stops(CAP);
const maskImage = [
  `radial-gradient(ellipse 100% 50% at right center,${cap})`,
  `linear-gradient(to bottom,${stops(RAIL)})`,
  `radial-gradient(ellipse 100% 50% at left center,${cap})`,
].join(',');
function field(dark: boolean) {
  return `conic-gradient(from -180deg,${SPECTRUM.map(
    ([turn, light, night, alpha]) =>
      `${dark ? night : light}${Math.round(alpha * 255)
        .toString(16)
        .padStart(2, '0')} ${(turn + 0.5) * 360}deg`,
  ).join(',')})`;
}
const day = field(false);
const night = field(true);
const samples = 120;

/** The field turns as a square texture underneath the stationary capsule rim.
 * Only the texture rotates, with no JS frame loop or animated gradient stops. */
export const Spectrum = memo(function Spectrum({ width, height, dark, animate }: SpectrumProps) {
  const rotor = useRef<HTMLDivElement>(null);
  const bounds = useRef({ width, height });
  useEffect(() => {
    bounds.current = { width, height };
  }, [width, height]);
  const radius = Math.round(RADIUS * height);
  const maskSize = `${radius}px 100%,max(0px,100% - ${2 * radius}px) 100%,${radius}px 100%`;
  useEffect(() => {
    const node = rotor.current;
    if (!animate || !node?.animate) return;
    const { width, height } = bounds.current;
    const frames = Array.from({ length: samples + 1 }, (_, index) => ({
      transform: `rotate(${orbitAngle(REST + index / samples, width, height)}rad)`,
    }));
    const motion = node.animate(frames, { duration: ORBIT });
    return () => motion.cancel();
  }, [animate]);
  return (
    <div
      aria-hidden
      style={{
        pointerEvents: 'none',
        position: 'absolute',
        inset: height / 2 - radius,
        overflow: 'hidden',
        maskImage,
        maskSize,
        maskPosition: 'left,center,right',
        maskRepeat: 'no-repeat',
        WebkitMaskImage: maskImage,
        WebkitMaskSize: maskSize,
        WebkitMaskPosition: 'left,center,right',
        WebkitMaskRepeat: 'no-repeat',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          margin: -1.5 * height,
          width: 3 * height,
          height: 3 * height,
          transform: `scaleX(${width / height})`,
          transition: animate ? `transform ${RESIZE}ms cubic-bezier(.45,0,.55,1)` : undefined,
        }}
      >
        <div
          ref={rotor}
          style={{
            width: '100%',
            height: '100%',
            backgroundImage: dark ? night : day,
            transform: `rotate(${orbitAngle(REST, width, height)}rad)`,
          }}
        />
      </div>
    </div>
  );
});
