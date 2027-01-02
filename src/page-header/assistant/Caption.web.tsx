import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Text } from '../../typography/Typography';
import { FADE, FOCUS, READING_EDGE_PERCENT } from './motion';
import type { CaptionProps } from './types';

const center: CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

export function Caption({
  text,
  color,
  variant,
  maxScale,
  route,
  rtl,
  reveal,
  leaving,
}: CaptionProps) {
  const line = useRef<HTMLSpanElement>(null);
  const soft = useRef<HTMLSpanElement>(null);
  const sharp = useRef<HTMLSpanElement>(null);
  const { from, travel } = route;
  useLayoutEffect(() => {
    const caption = line.current;
    if (!caption?.animate || !soft.current || !sharp.current || !reveal) return;
    const animations = [
      sharp.current.animate(
        [{ maskPosition: rtl ? '0%' : '100%' }, { maskPosition: rtl ? '100%' : '0%' }],
        { duration: FOCUS, easing: 'cubic-bezier(.3,0,.38,1)' },
      ),
      soft.current.animate(
        [
          { opacity: 0 },
          { opacity: 0.55, offset: 0.17 },
          { opacity: 0.22, offset: 0.68 },
          { opacity: 0 },
        ],
        { duration: FOCUS },
      ),
    ];
    if (travel)
      animations.push(
        caption.animate(
          [{ transform: `translateX(${from}px)` }, { transform: `translateX(${-from}px)` }],
          { duration: travel, delay: 1300, fill: 'both' },
        ),
      );
    return () =>
      animations.forEach((animation) => {
        animation.cancel();
      });
  }, [from, travel, rtl, reveal]);
  const edge = travel
    ? `linear-gradient(to right,transparent,#000 ${READING_EDGE_PERCENT}%,#000 ${100 - READING_EDGE_PERCENT}%,transparent)`
    : undefined;
  const content = (
    <Text
      numberOfLines={1}
      variant={variant}
      maxFontSizeMultiplier={maxScale}
      style={{ color, flexShrink: 0 }}
    >
      {text}
    </Text>
  );
  return (
    <span
      aria-hidden
      style={{
        ...center,
        overflow: 'hidden',
        borderRadius: 999,
        maskImage: edge,
        opacity: leaving ? 0 : 1,
        transition: leaving ? `opacity ${FADE}ms ease-in` : undefined,
      }}
    >
      <span ref={line} style={center}>
        {reveal && (
          <span ref={soft} style={{ ...center, opacity: 0, filter: 'blur(2px)' }}>
            {content}
          </span>
        )}
        <span
          ref={sharp}
          style={
            reveal
              ? {
                  ...center,
                  maskImage: `linear-gradient(to ${rtl ? 'left' : 'right'},#000 34%,transparent 66%)`,
                  maskSize: '300% 100%',
                  maskPosition: rtl ? '100%' : '0%',
                }
              : center
          }
        >
          {content}
        </span>
      </span>
    </span>
  );
}
