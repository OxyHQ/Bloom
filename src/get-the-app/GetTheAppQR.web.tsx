import { useWindowWidthClass } from '../hooks/use-width-class';
import { getTheAppRoom, getTheAppSize, widths, wideWidths } from './sizes';
import type { GetTheAppQRProps } from './types';
import { Prompt } from './Prompt.web';

export { getTheAppRoom } from './sizes';

/** The exact bottom clearance the corner reserves at this window width. */
export function useGetTheAppRoom(wideOnly = false): number {
  const width = useWindowWidthClass(wideOnly ? wideWidths : widths);
  return getTheAppRoom(width, wideOnly);
}

export function GetTheAppQR({ wideOnly = false, ...props }: GetTheAppQRProps) {
  const width = useWindowWidthClass(wideOnly ? wideWidths : widths);
  const room = getTheAppRoom(width, wideOnly);
  if (!room || !props.link.trim()) return null;

  // A new destination must never show the previous link, even while encoding.
  return <Prompt key={props.link} {...props} size={getTheAppSize(width)} room={room} />;
}
