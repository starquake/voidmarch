/** A cell of the crosshair, in art pixels from its center. */
export type Cell = readonly [number, number];

const ARM_CELLS = [2, 3, 4, 5];

/** The drawn crosshair (#408, mockup A): a dot and four arms with a gap, like the system's crosshair cursor. */
export const CROSSHAIR_CELLS: readonly Cell[] = [
  [0, 0],
  ...ARM_CELLS.flatMap((d): Cell[] => [
    [d, 0],
    [-d, 0],
    [0, d],
    [0, -d],
  ]),
];

/** The cells beside cells that aren't cells themselves: the dark edge that keeps the crosshair seen on bright stars. */
export function edgeCells(cells: readonly Cell[]): Cell[] {
  const key = (x: number, y: number): string => `${String(x)},${String(y)}`;
  const inside = new Set(cells.map(([x, y]) => key(x, y)));
  const edge = new Map<string, Cell>();
  for (const [x, y] of cells) {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const k = key(x + dx, y + dy);
      if (!inside.has(k)) {
        edge.set(k, [x + dx, y + dy]);
      }
    }
  }

  return [...edge.values()];
}
