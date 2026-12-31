/** Keep the fewest lots for each refund subtotal. Stop extending paid debts. */
export function suggestSale(
  lots: readonly { tile: number; amount: number }[],
  debt: number,
): number[] {
  if (debt <= 0) return [];
  const plans = new Map<number, number[]>([[0, []]]);
  let best = Infinity;
  let selection: number[] = [];
  for (const { tile, amount } of lots) {
    for (const [sum, tiles] of [...plans]) {
      const total = sum + amount;
      if (total >= debt) {
        if (
          total < best ||
          (total === best && tiles.length + 1 < selection.length)
        ) {
          selection = [...tiles, tile];
          best = total;
        }
      } else if ((plans.get(total)?.length ?? Infinity) > tiles.length + 1)
        plans.set(total, [...tiles, tile]);
    }
  }
  return selection;
}
