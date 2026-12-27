import type { ClientRoomState, LanceScore, Team } from "@mus/shared";
import { formatHand, teamName } from "../lib/format.js";

type ConteoProps = {
  state: ClientRoomState;
  onNext: () => void;
  onNewMatch: () => void;
};

export function Conteo({ state, onNext, onNewMatch }: ConteoProps) {
  const summary = state.roundSummary;
  if (!summary) return null;
  const finished = state.winnerTeam !== null || state.phase === "finished" || state.status === "finished";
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

        <div className="lance-grid">
          <LanceTile title="Grande" score={summary.grande} />
          <LanceTile title="Chica" score={summary.chica} />
          <LanceTile title="Pares" score={summary.pares} />
          <LanceTile title={lastLabel} score={last} />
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
                <span className="mono">{formatHand(hand)}</span>
              </div>
            );
          })}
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
          <button
            className="btn btn-gold"
            type="button"
            onClick={onNext}
            disabled={!state.legalActions.includes("next_round")}
          >
            Siguiente mano
          </button>
        )}
      </section>
    </div>
  );
}

function LanceTile({ title, score }: { title: string; score: LanceScore | null }) {
  const winner = score?.winnerTeam;
  return (
    <article className="lance-tile">
      <strong>
        {title}
        {score && score.points > 0 ? ` · +${score.points} ${winner !== null && winner !== undefined ? teamName(winner) : ""}` : ""}
      </strong>
      <span>
        {winner === null || winner === undefined
          ? score?.detail ?? "Sin resultado"
          : `Gana ${teamName(winner)}`}
      </span>
    </article>
  );
}
