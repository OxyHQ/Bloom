/**
 * The on-screen half of `Toaster`: the platform host, one `Positioner` per
 * position and a row per toast. `Toaster` loads it with the first toast, so an
 * app that has not shown one yet does not carry it.
 */
import * as React from 'react';

import type { PresenceChildProps } from '../motion/leaving';
import { Presence } from '../motion/presence';
import { DynamicToastContext, ToastContext } from './context';
import { Positioner } from './Positioner';
import { getOrderedToastIds } from './row-geometry';
import { ToastHost } from './ToastHost';
import { ToastRow } from './ToastRow';
import { toastStore } from './toast-store';
import type {
  DynamicToastContextType,
  StableToastContextType,
  ToasterProps,
  ToastPosition,
  ToastProps,
  ToastRef,
} from './types';

export interface ToasterOverlayProps {
  ToasterOverlayWrapper: ToasterProps['ToasterOverlayWrapper'];
  ToastWrapper: ToasterProps['ToastWrapper'];
  stableValue: StableToastContextType;
  dynamicValue: DynamicToastContextType;
  toastsByPosition: Map<ToastPosition, ToastProps[]>;
  enableStacking: boolean;
  positionerStyle: ToasterProps['positionerStyle'];
  style: ToasterProps['style'];
  styleOverrides: ToasterProps['styles'];
  onDismiss: (id: string | number) => void;
}

export function ToasterOverlay({
  ToasterOverlayWrapper,
  ToastWrapper,
  stableValue,
  dynamicValue,
  toastsByPosition,
  enableStacking,
  positionerStyle,
  style,
  styleOverrides,
  onDismiss,
}: ToasterOverlayProps) {
  return (
    <ToastHost ToasterOverlayWrapper={ToasterOverlayWrapper}>
      <ToastContext.Provider value={stableValue}>
        <DynamicToastContext.Provider value={dynamicValue}>
          {Array.from(toastsByPosition, ([currentPosition, toastsForPosition]) => {
            const orderedToastIds = getOrderedToastIds(
              toastsForPosition,
              currentPosition,
              enableStacking,
            );

            return (
              <Positioner key={currentPosition} position={currentPosition} style={positionerStyle}>
                <Presence
                  items={toastsForPosition.map((toast, index) => (
                    <ToastEntry
                      key={toast.id}
                      exit
                      wrapper={ToastWrapper}
                      rowRef={toastStore.getToastRef(toast.id)}
                      {...toast}
                      style={toast.style ?? style}
                      styles={toast.styles ?? styleOverrides}
                      index={index}
                      numberOfToasts={toastsForPosition.length}
                      orderedToastIds={orderedToastIds}
                      onDismiss={onDismiss}
                    />
                  ))}
                />
              </Positioner>
            );
          })}
        </DynamicToastContext.Provider>
      </ToastContext.Provider>
    </ToastHost>
  );
}

type ToastEntryProps = React.ComponentProps<typeof ToastRow> &
  PresenceChildProps & {
    wrapper: ToasterProps['ToastWrapper'];
    rowRef: React.Ref<ToastRef> | undefined;
  };

/**
 * One row of a position's stack, in the consumer's `ToastWrapper` when there
 * is one. Its own element in the `Presence`, so a dismissed row (wrapped or
 * not) stays for its exit on the web; only the row's anchor reads that it is
 * leaving, so the memoized row itself does not re-render.
 */
function ToastEntry({ wrapper: Wrapper, rowRef, exit: _exit, ...row }: ToastEntryProps) {
  const element = <ToastRow {...row} ref={rowRef} />;
  return Wrapper ? <Wrapper toastId={row.id}>{element}</Wrapper> : element;
}
