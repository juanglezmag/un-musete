import { useEffect, useState } from "react";
import type { ClientRoomState, LanceScore, Team } from "@mus/shared";
import { formatHand, formatHandBreakdown, formatLanceReason, teamName } from "../lib/format.js";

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

  useEffect(() => {
    if (awaitingRound !== null && state.roundNumber !== awaitingRound) {
      setAwaitingRound(null);
    }
  }, [awaitingRound, state.roundNumber]);

  useEffect(() => {
    if (nextLocked) setAwaitingRound(null);
  }, [nextLocked]);

  if (!summary) return null;
  const last = summary.juego ?? summary.punto;
  const lastLabel = summary.juego ? "Juego" : "Punto";

  return (
    <div className="conteo-overlay">
      <section className="conteo-card">
        <p className="eyebrow">Fin de mano · Conteo</p>
        <h2 className="display-title conteo-title">
          {finished
            ? `${teamName(state.winnerTeam ?? 0)} gana la vaca`
            : "Amarracos de la ronda"}
        </h2>
        {summary.ordagoWinner !== undefined ? (
          <p className="subtitle">Órdago de {teamName(summary.ordagoWinner)}</p>
        ) : null}

        <div className="conteo-scroll">
          <div className="lance-list">
            <LanceBlock title="Grande" score={summary.grande} state={state} />
            <LanceBlock title="Chica" score={summary.chica} state={state} />
            <LanceBlock title="Pares" score={summary.pares} state={state} />
            <LanceBlock title={lastLabel} score={last} state={state} />
          </div>

          <div className="revealed">
            <p className="eyebrow">Manos reveladas</p>
            {summary.revealedHands.map((hand, seat) => {
              const player = state.seats[seat];
              return (
                <div className="revealed-row" key={seat}>
                  <span>
                    {player?.name ?? `Asiento ${seat}`} ({teamName((seat % 2) as Team)})
                  </span>
                  <span className="revealed-hand">{formatHand(hand)}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="score-pills">
          <span>
            Oros · {state.scores.piedras[0]} ({state.scores.juegos[0]}/3)
          </span>
          <span>
            Copas · {state.scores.piedras[1]} ({state.scores.juegos[1]}/3)
          </span>
        </div>

        {finished ? (
          <button className="btn btn-gold" type="button" onClick={onNewMatch}>
            Nueva partida
          </button>
        ) : (
          <>
            <button
              className="btn btn-gold"
              type="button"
              onClick={() => {
                setAwaitingRound(state.roundNumber);
                onNext();
              }}
              disabled={
                !state.legalActions.includes("next_round") || awaitingRound === state.roundNumber
              }
            >
              Siguiente mano
            </button>
            <p className="conteo-hint">Cualquier jugador puede pulsar para empezar la siguiente mano.</p>
          </>
        )}
      </section>
    </div>
  );
}

function LanceBlock({
  title,
  score,
  state,
}: {
  title: string;
  score: LanceScore | null;
  state: ClientRoomState;
}) {
  if (!score) {
    return (
      <article className="lance-block">
        <div className="lance-block-head">
          <strong>{title}</strong>
        </div>
        <p className="lance-reason">Sin resultado</p>
      </article>
    );
  }

  const winner = score.winnerTeam;
  const winnerLabel = winner !== null ? teamName(winner) : null;

  return (
    <article className={`lance-block${score.deje ? " is-deje" : ""}`}>
      <div className="lance-block-head">
        <strong>{title}</strong>
        <div className="lance-block-meta">
          {score.wonByMano ? <span className="badge badge-mano">Mano</span> : null}
          {score.deje ? <span className="badge badge-deje">Deje cobrado</span> : null}
          {winnerLabel && score.points > 0 ? (
            <span className="lance-total">
              +{score.points} {winnerLabel}
            </span>
          ) : winnerLabel ? (
            <span className="lance-total">{winnerLabel}</span>
          ) : null}
        </div>
      </div>

      <p className="lance-reason">{formatLanceReason(score)}</p>

      {winnerLabel ? <p className="lance-winner">Gana {winnerLabel}</p> : null}

      <div className="lance-breakdown">
        {score.betPoints > 0 ? <span>Apuesta +{score.betPoints}</span> : null}
        {score.handPoints > 0 ? <span>Jugada +{score.handPoints}</span> : null}
        {score.deje ? <span>Deje ya cobrado · +{score.points}</span> : null}
      </div>

      {score.handBreakdown.length > 0 ? (
        <ul className="hand-breakdown">
          {score.handBreakdown.map((row) => (
            <li key={`${row.seat}-${row.label}`}>
              {formatHandBreakdown(row, state.seats[row.seat]?.name)}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
