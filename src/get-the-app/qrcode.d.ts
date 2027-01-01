// Only the encoder runs in the browser. The server package's declarations
// import Node streams and change the timer types of every React Native app.
declare module 'qrcode' {
  export interface BitMatrix {
    readonly size: number;
    get(row: number, column: number): number;
  }

  export function create(
    link: string,
    options: { errorCorrectionLevel: 'M' },
  ): { modules: BitMatrix };
  const encoder: { create: typeof create };
  export default encoder;
}
