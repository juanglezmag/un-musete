import type { Card, GamePhase, HandBreakdown, Lance, LanceScore, Seat, Team } from "@mus/shared";
import { TEAM_NAMES, teamOfSeat } from "@mus/shared";

const RANK_NAME: Record<Card["rank"], string> = {
  1: "As",
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  6: "6",
  7: "7",
  10: "Sota",
  11: "Caballo",
  12: "Rey",
};

const RANK_SHORT: Record<Card["rank"], string> = {
  ...RANK_NAME,
  11: "Cab.",
};

const SUIT_LABEL: Record<Card["suit"], string> = {
  oros: "Oros",
  copas: "Copas",
  espadas: "Espadas",
  bastos: "Bastos",
};

export const OPENING_PRESETS = [2, 4, 5, 10] as const;
export const RAISE_PRESETS = [2, 4, 5, 10] as const;

export function teamName(team: Team): string {
  return TEAM_NAMES[team];
}

export function seatTeamName(seat: Seat): string {
  return TEAM_NAMES[teamOfSeat(seat)];
}

export function lanceLabel(lance: Lance | GamePhase | null): string {
  switch (lance) {
    case "grande":
      return "Grande";
    case "chica":
      return "Chica";
    case "pares":
      return "Pares";
    case "juego":
      return "Juego";
    case "punto":
      return "Punto";
    case "mus":
      return "Mus";
    case "discard":
      return "Descarte";
    default:
      return "Mesa";
  }
}

export function formatCard(card: Card): string {
  return `${RANK_SHORT[card.rank]} ${SUIT_LABEL[card.suit]}`;
}

export function formatCardAria(card: Card): string {
  return `${RANK_NAME[card.rank]} de ${SUIT_LABEL[card.suit]}`;
}

export function formatHand(hand: Card[] | null): string {
  if (!hand || hand.length === 0) return "—";
  return hand.map(formatCard).join(" · ");
}

export function formatCall(call: string | undefined): string | null {
  if (!call) return null;
  if (call === "mus") return "Mus";
  if (call === "no mus") return "Corto";
  if (call === "paso") return "Paso";
  if (call === "quiero") return "Quiero";
  if (call === "no quiero") return "No quiero";
  if (call === "órdago") return "Órdago";
  const envido = call.match(/^envido (\d+)( más)?$/);
  if (envido) return envido[2] ? `Envido +${envido[1]}` : `Envido ${envido[1]}`;
  const discard = call.match(/^descartes (\d+)$/);
  if (discard) return `Descartes ${discard[1]}`;
  return call;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase();
  return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase();
}

export function relativeSeats(mySeat: Seat | null): {
  me: Seat;
  partner: Seat;
  left: Seat;
  right: Seat;
} {
  const me = mySeat ?? 0;
  return {
    me,
    partner: ((me + 2) % 4) as Seat,
    left: ((me + 3) % 4) as Seat,
    right: ((me + 1) % 4) as Seat,
  };
}

export function clampAmount(value: number, minAmount: number, maxAmount: number): number {
  if (maxAmount < minAmount) return minAmount;
  return Math.min(maxAmount, Math.max(minAmount, value));
}

export function legalPresets(presets: readonly number[], minAmount: number, maxAmount: number): number[] {
  return presets.filter((amount) => amount >= minAmount && amount <= maxAmount);
}

export function formatHandBreakdown(row: HandBreakdown, playerName?: string): string {
  const jugada = `${row.label} +${row.points}`;
  return playerName ? `${playerName} · ${jugada}` : jugada;
}

export function formatLanceReason(score: LanceScore): string {
  return score.reason || score.detail || "Sin resultado";
}
