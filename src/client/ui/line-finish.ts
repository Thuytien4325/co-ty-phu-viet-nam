import {
  getBoard,
  isCityTile,
  isResortTile,
} from "../../shared/board/index.js";
import type { PublicState } from "../../shared/engine/index.js";

/** Mirror instantWin: all purchasable spaces along a side, including resorts. */
export function lineFinishTiles(state: PublicState | null): Set<number> {
  const result = new Set<number>();
  if (
    !state ||
    state.status !== "active" ||
    state.config.lineMonopoly === false
  )
    return result;
  const owners = new Map(state.properties.map((p) => [p.tile, p.owner]));
  const edges: number[][] = [[], [], [], []];
  for (const tile of getBoard(state.config)) {
    if (isCityTile(tile) || isResortTile(tile))
      edges[tile.side - 1].push(tile.index);
  }
  for (const edge of edges) {
    if (edge.length < 2) continue;
    for (const player of state.players) {
      if (player.bankrupt) continue;
      const missing = edge.filter((index) => owners.get(index) !== player.seat);
      if (missing.length === 1) result.add(missing[0]);
    }
  }
  return result;
}
