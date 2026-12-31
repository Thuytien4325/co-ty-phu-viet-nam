import type {
  GameEvent,
  PropertyState,
  Seat,
  WorldEvent,
} from "../shared/engine/types.js";

export function siteColor(
  event: WorldEvent | null | undefined,
  lot: PropertyState | null | undefined,
) {
  if (!lot || !event) return;
  if (event.kind === "crisis" || event.kind === "inflation") {
    if (lot.owner !== null) return;
    return event.kind === "crisis" ? "#10c983" : "#ff513b";
  }
  if (!event.tiles.includes(lot.tile)) return;
  switch (event.kind) {
    case "flood":
      return "#00c9ff";
    case "free_parking":
      return "#10c983";
    case "lightning":
    case "blackout":
      return "#9854ff";
    case "storm":
    case "quake":
    case "hail":
      return "#ff513b";
    case "boom":
    case "golden_hour":
    case "traffic":
    case "night_owl":
    case "tourism":
    case "land_grab":
    case "concert":
    case "danang":
      return "#ffb000";
  }
}
export function playerEffect(e: GameEvent, seat: number) {
  if (e.type === "WorldEventChanged" && e.event) {
    const value = e.event.transfers.find((t) => t.seat === seat)?.amount;
    if (value) return value > 0 ? "bonus" : "fine";
    if (e.event.racers?.some((s) => s === seat)) return "race";
  }
  if (e.type === "PlayerDebuffed" && e.seat === seat) {
    if (e.skipNextTurn || e.buySurcharge || e.rollPenalty) return "fine";
    if (e.freeNextRent || e.chosenRoll) return "bonus";
  }
  if (e.type === "PositionsSwapped" && (e.a === seat || e.b === seat))
    return "swap";
  return "";
}

export type CashTransfer = {
  from: Seat | null;
  to: Seat | null;
  amount: number;
  tile?: number;
};

export function cashTransfer(event: GameEvent): CashTransfer | null {
  switch (event.type) {
    case "SalaryPaid":
      return { from: null, to: event.seat, amount: event.amount };
    case "PropertySold":
      return {
        from: null,
        to: event.seat,
        amount: event.amount,
        tile: event.tile,
      };
    case "RentPaid":
      return {
        from: event.seat,
        to: event.owner,
        tile: event.tile,
        amount: event.amount,
      };
    case "MoneyTransferred":
      return { from: event.from, to: event.to, amount: event.amount };
    case "BoughtOut":
      return {
        from: event.seat,
        to: event.previousOwner,
        tile: event.tile,
        amount: event.amount,
      };
    case "PropertyBought":
    case "PropertyUpgraded":
      return {
        from: event.seat,
        to: null,
        amount: event.amount,
        tile: event.tile,
      };
    default:
      return null;
  }
}
