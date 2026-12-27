/** The decimals a number keeps on the line: fewer bytes, and a thing that stands still reads the same each time. */
export const r1 = (x: number): number => Math.round(x * 10) / 10;
export const r3 = (x: number): number => Math.round(x * 1000) / 1000;
export const r5 = (x: number): number => Math.round(x * 100000) / 100000;
