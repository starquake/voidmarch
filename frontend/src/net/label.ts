/** What another ship's name label shows. */
export interface ShipLabel {
  name: string;
  color: number;
  squadron: string;
}

/**
 * Copies next into shown, and reports whether the label changed and so must
 * be drawn again. A player back on a new connection can have another color
 * (#584), and one who switched squadrons another squadron.
 */
export function relabel(shown: ShipLabel, next: ShipLabel): boolean {
  if (shown.name === next.name && shown.color === next.color && shown.squadron === next.squadron) {
    return false;
  }
  shown.name = next.name;
  shown.color = next.color;
  shown.squadron = next.squadron;

  return true;
}
