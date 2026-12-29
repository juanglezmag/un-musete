import { useEffect, useState } from "react";
import type { Card, ClientRoomState, LanceScore, Seat } from "@mus/shared";
import { SpanishCard } from "../components/SpanishCard.js";
import { conteoSeats, jugadaChip, lanceLabel, seatTeamName, teamName, teamShort } from "../lib/format.js";

type ConteoProps = {
  state: ClientRoomState;
  onNext: () => void;
  onNewMatch: () => void;
  nextLocked?: boolean;
};

export function Conteo({ state, onNext, onNewMatch, nextLocked = false }: ConteoProps) {
  const summary = state.roundSummary;
  const [awaitingRound, setAwaitingRound] = useState<number | null>(null);
  const finished = state.winnerTeam !== null || state.phase === "finished" || state.status === "finished";
  const seats = conteoSeats(state.mySeat);
  const ready = new Set(state.readyForNext);
  const readyCount = state.readyForNext.length;
  const connectedCount = state.seats.filter((player) => player?.connected).length;
  const iAmReady = state.mySeat !== null && ready.has(state.mySeat);

  useEffect(() => {
    if (awaitingRound !== null && state.roundNumber !== awaitingRound) {
      setAwaitingRound(null);
    }
  }, [awaitingRound, state.roundNumber]);

  useEffect(() => {
    if (nextLocked) setAwaitingRound(null);
  }, [nextLocked]);

  if (!summary) return null;

  const lastLance = summary.juego ? "juego" : summary.punto ? "punto" : "juego";
  const lastScore = summary.juego ?? summary.punto;
  const orosDelta = piedrasDelta(summary.scoreBefore[0], summary.scoreAfter[0]);
  const copasDelta = piedrasDelta(summary.scoreBefore[1], summary.scoreAfter[1]);
  const waiting = iAmReady || awaitingRound === state.roundNumber;

  return (
    <div className="conteo-overlay">
      <section className="conteo-cruz">
        <SeatHands
          name={playerName(state, seats.partner)}
          role="Tu pareja"
          team={seatTeamName(seats.partner)}
          hand={summary.revealedHands[seats.partner] ?? null}
          ready={ready.has(seats.partner)}
          layout="row"
        />

        <div className="conteo-rivals">
          <SeatHands
            name={playerName(state, seats.left)}
            team={seatTeamName(seats.left)}
            hand={summary.revealedHands[seats.left] ?? null}
            ready={ready.has(seats.left)}
            layout="fan"
          />
          <SeatHands
            name={playerName(state, seats.right)}
            team={seatTeamName(seats.right)}
            hand={summary.revealedHands[seats.right] ?? null}
            ready={ready.has(seats.right)}
            layout="fan"
          />
        </div>

        <div className="conteo-felt">
          {summary.juegoWinner !== null ? (
            <p className="conteo-juego-banner">¡Juego para {teamName(summary.juegoWinner)}!</p>
          ) : null}
          {finished ? (
            <p className="conteo-vaca">{teamName(state.winnerTeam ?? 0)} gana la vaca</p>
          ) : null}
          {summary.ordagoWinner !== undefined ? (
            <p className="conteo-ordago">Órdago de {teamName(summary.ordagoWinner)}</p>
          ) : null}
          <div className="conteo-scoreline">
            <span>
              Oros {summary.scoreBefore[0]} → {summary.scoreAfter[0]}
              {orosDelta > 0 ? ` (+${orosDelta})` : ""}
            </span>
            <span>
              {copasDelta > 0 ? `(+${copasDelta}) ` : ""}
              {summary.scoreBefore[1]} → {summary.scoreAfter[1]} Copas
            </span>
          </div>
          <div className="conteo-lance-pills">
            <LancePill title="Grande" score={summary.grande} />
            <LancePill title="Chica" score={summary.chica} />
            <LancePill title="Pares" score={summary.pares} />
            <LancePill title={lanceLabel(lastLance)} score={lastScore} />
          </div>
        </div>

        <SeatHands
          name={`${playerName(state, seats.me)} (Tú)`}
          team={seatTeamName(seats.me)}
          hand={summary.revealedHands[seats.me] ?? state.myHand}
          ready={ready.has(seats.me)}
          layout="row"
          mine
        />

        {finished ? (
          <button className="btn btn-gold conteo-cta" type="button" onClick={onNewMatch}>
            Nueva partida
          </button>
        ) : (
          <button
            className="btn btn-gold conteo-cta"
            type="button"
            disabled={waiting || nextLocked || !state.legalActions.includes("next_round")}
            onClick={() => {
              setAwaitingRound(state.roundNumber);
              onNext();
            }}
          >
            {waiting
              ? `Esperando al resto (${readyCount}/${connectedCount})…`
              : `Listo para siguiente mano (${readyCount}/${connectedCount})`}
          </button>
        )}
      </section>
    </div>
  );
}

function SeatHands({
  name,
  role,
  team,
  hand,
  ready,
  layout,
  mine = false,
}: {
  name: string;
  role?: string;
  team: string;
  hand: Card[] | null;
  ready: boolean;
  layout: "row" | "fan";
  mine?: boolean;
}) {
  const cards = hand ?? [];
  return (
    <article className={`conteo-seat${mine ? " is-mine" : ""}`}>
      <header className={`conteo-seat-head${layout === "fan" ? " is-compact" : ""}`}>
        <div className="conteo-seat-who">
          <strong>{name}</strong>
          {role ? <span className="conteo-role">{role}</span> : null}
          {layout === "row" ? <span className="conteo-team">{team}</span> : null}
          {layout === "fan" && ready ? (
            <span className="conteo-ready" aria-label="Listo">
              ✓
            </span>
          ) : null}
        </div>
        <div className="conteo-seat-meta">
          {layout === "fan" ? <span className="conteo-team">{team}</span> : null}
          <span className="conteo-chip">{jugadaChip(hand)}</span>
          {layout === "row" && ready ? (
            <span className="conteo-ready" aria-label="Listo">
              ✓
            </span>
          ) : null}
        </div>
      </header>
      <div className={layout === "fan" ? "conteo-fan" : "conteo-row"}>
        {cards.map((card, index) => (
          <SpanishCard key={`${card.suit}-${card.rank}-${index}`} card={card} />
        ))}
      </div>
    </article>
  );
}

function LancePill({ title, score }: { title: string; score: LanceScore | null }) {
  const winner = score?.winnerTeam ?? null;
  const points = score?.points ?? 0;
  return (
    <span className="conteo-lance-pill">
      <em>{title}</em>
      {winner !== null && points > 0 ? (
        <strong>
          +{points} {teamShort(winner)}
        </strong>
      ) : winner !== null ? (
        <strong>{teamShort(winner)}</strong>
      ) : (
        <strong>—</strong>
      )}
    </span>
  );
}

function playerName(state: ClientRoomState, seat: Seat): string {
  return state.seats[seat]?.name ?? `Asiento ${seat}`;
}

function piedrasDelta(before: number, after: number): number {
  return after >= before ? after - before : 0;
}
