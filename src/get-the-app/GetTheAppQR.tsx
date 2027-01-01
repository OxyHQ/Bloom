import type { GetTheAppQRProps } from './types';

/** A desktop-web affordance. Native apps have no download corner. */
export function GetTheAppQR(_props: GetTheAppQRProps) {
  return null;
}

export function getTheAppRoom(_width: number, _wideOnly = false): number {
  return 0;
}

export function useGetTheAppRoom(_wideOnly = false): number {
  return 0;
}
