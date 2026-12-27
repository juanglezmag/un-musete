import type { Card } from "@mus/shared";

const SUIT_ROW: Record<Card["suit"], number> = {
  oros: 0,
  copas: 1,
  espadas: 2,
  bastos: 3,
};

type SpanishCardProps = {
  card?: Card;
  back?: boolean;
  selected?: boolean;
  selectable?: boolean;
  onClick?: () => void;
};

export function SpanishCard({ card, back = false, selected = false, selectable = false, onClick }: SpanishCardProps) {
  const col = back || !card ? 1 : card.rank - 1;
  const row = back || !card ? 4 : SUIT_ROW[card.suit];
  const label = back || !card ? "Carta boca abajo" : `${card.rank} de ${card.suit}`;

  return (
    <button
      type="button"
      className={`spanish-card${selected ? " is-selected" : ""}${selectable ? " is-selectable" : ""}`}
      style={{
        backgroundImage: "url('/cards/baraja_completa.png')",
        backgroundSize: "1200% 500%",
        backgroundPosition: `${(col / 11) * 100}% ${(row / 4) * 100}%`,
      }}
      onClick={onClick}
      disabled={!selectable}
      aria-pressed={selectable ? selected : undefined}
      aria-label={label}
    />
  );
}
