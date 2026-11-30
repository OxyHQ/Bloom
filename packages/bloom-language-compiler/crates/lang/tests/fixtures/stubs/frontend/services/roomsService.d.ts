// A TS service whose calls give promises, awaited together from `.bloom` (`async let`).
export interface Room {
  id: string;
  title: string;
}
export declare const roomsService: {
  getRooms(): Promise<Room[]>;
  getPinned(): Promise<Room[]>;
};
export declare function runQuery<T>(queryFn: () => Promise<T>): void;
