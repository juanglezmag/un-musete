import type { Card, GamePhase, Lance, Seat, Team } from "@mus/shared";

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

const SUIT_LABEL: Record<Card["suit"], string> = {
  oros: "Oros",
  copas: "Copas",
  espadas: "Espadas",
  bastos: "Bastos",
};

export const OPENING_PRESETS = [2, 4, 5, 10] as const;
export const RAISE_PRESETS = [2, 4, 5, 10] as const;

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

export function formatCardAria(card: Card): string {
  return `${RANK_NAME[card.rank]} de ${SUIT_LABEL[card.suit]}`;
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

/** First letter of up to two words; emoji are kept only when there is no letter to show. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.flatMap((word) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? []);
  if (letters.length > 0) return letters.slice(0, 2).join("").toUpperCase();
  return [...(words[0] ?? "?")][0]!;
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

function effectiveRank(rank: Card["rank"]): number {
  if (rank === 3) return 12;
  if (rank === 2) return 1;
  return rank;
}

function juegoValue(rank: Card["rank"]): number {
  const value = effectiveRank(rank);
  return value >= 10 ? 10 : value;
}

function handSum(hand: Card[]): number {
  return hand.reduce((sum, card) => sum + juegoValue(card.rank), 0);
}

function paresKind(hand: Card[]): "none" | "par" | "medias" | "duples" {
  const counts = new Map<number, number>();
  for (const card of hand) {
    const rank = effectiveRank(card.rank);
    counts.set(rank, (counts.get(rank) ?? 0) + 1);
  }
  let pairs = 0;
  let medias = false;
  for (const count of counts.values()) {
    if (count === 4) return "duples";
    if (count === 3) medias = true;
    if (count === 2) pairs += 1;
  }
  if (pairs === 2) return "duples";
  if (medias) return "medias";
  if (pairs === 1) return "par";
  return "none";
}

export function jugadaChip(hand: Card[] | null): string {
  if (!hand || hand.length === 0) return "—";
  const kind = paresKind(hand);
  const sum = handSum(hand);
  const juego = sum >= 31;
  const paresLabel = kind === "duples" ? "Duples" : kind === "medias" ? "Medias" : kind === "par" ? "Par" : null;
  if (paresLabel && juego) return `${paresLabel} · ${sum}`;
  if (paresLabel) return paresLabel;
  if (juego) return `Juego ${sum}`;
  return "Punto";
}

/** Teams as a player says them at the table. */
export function sideName(team: Team, myTeam: Team): string {
  return team === myTeam ? "Nosotros" : "Ellos";
}

export function cardKey(card: Card): string {
  return `${card.suit}-${card.rank}`;
}

/** Highest card first, the way players hold a mus hand. */
export function sortHand(hand: Card[]): Card[] {
  return [...hand].sort((a, b) => effectiveRank(b.rank) - effectiveRank(a.rank));
}

export function clampAmount(value: number, minAmount: number, maxAmount: number): number {
  if (maxAmount < minAmount) return minAmount;
  return Math.min(maxAmount, Math.max(minAmount, value));
}

export function legalPresets(presets: readonly number[], minAmount: number, maxAmount: number): number[] {
  return presets.filter((amount) => amount >= minAmount && amount <= maxAmount);
}
