import { useEffect, useMemo, useState } from "react";
import type { ClientRoomState, Lance, LanceScore, RoundSummary, Seat } from "@mus/shared";
import { teamOfSeat } from "@mus/shared";
import { Icon } from "../components/Icon.js";
import { ScoreSide } from "../components/ScoreSide.js";
import { SpanishCard } from "../components/SpanishCard.js";
import { cardKey, jugadaChip, lanceLabel, relativeSeats, sideName, sortHand } from "../lib/format.js";
import { sound } from "../lib/sound.js";

const FIRST_STEP_MS = 700;
const STEP_MS = 1300;

type ConteoProps = {
  state: ClientRoomState;
  summary: RoundSummary;
  error: unknown;
  onNext: () => void;
  onNewMatch: () => void;
  onHelp: () => void;
};

type Step = { lance: Lance; score: LanceScore };

/** The count, told lance by lance in the order it is collected. A tap jumps to the end. */
export function Conteo({ state, summary, error, onNext, onNewMatch, onHelp }: ConteoProps) {
  const steps = useMemo(() => stepsOf(summary), [summary]);
  const paid = useMemo(() => steps.filter((step) => step.score.winnerTeam !== null), [steps]);
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? paid.length : 0));
  const [ended, setEnded] = useState(prefersReducedMotion);
  const [picked, setPicked] = useState<Lance | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (ended) return;
    const timer = window.setTimeout(
      () => {
        if (shown >= paid.length) {
          setEnded(true);
          return;
        }
        setShown(shown + 1);
        sound.stone();
      },
      shown === 0 ? FIRST_STEP_MS : STEP_MS,
    );
    return () => window.clearTimeout(timer);
  }, [shown, ended, paid.length]);

  useEffect(() => {
    if (ended && summary.juegoWinner !== null) sound.win();
  }, [ended, summary.juegoWinner]);

  useEffect(() => {
    if (error) setSent(false);
  }, [error]);

  const seats = relativeSeats(state.mySeat);
  const myTeam = teamOfSeat(seats.me);
  const theirTeam = myTeam === 0 ? 1 : 0;
  const collected = paid.slice(0, shown);
  const last = collected.at(-1) ?? null;
  const focus = ended ? steps.find((step) => step.lance === picked) ?? null : last;
  const finished = state.winnerTeam !== null;
  const ready = new Set(state.readyForNext);
  const connected = state.seats.filter((player) => player?.connected).length;
  const waiting = sent || (state.mySeat !== null && ready.has(state.mySeat));

  const side = (team: 0 | 1, mirrored = false) => {
    const won = collected.reduce((sum, step) => sum + (step.score.winnerTeam === team ? step.score.points : 0), 0);
    return (
      <ScoreSide
        name={sideName(team, myTeam)}
        piedras={summary.scoreBefore[team] + won}
        juegos={state.scores.juegos[team] - (summary.juegoWinner === team && !ended ? 1 : 0)}
        gain={!ended && last?.score.winnerTeam === team ? last.score.points : 0}
        popKey={shown}
        mirrored={mirrored}
      />
    );
  };

  const hand = (seat: Seat, area: string) => {
    const cards = summary.revealedHands[seat] ?? [];
    const gain = collected.reduce(
      (sum, step) =>
        sum + step.score.handBreakdown.reduce((own, row) => own + (row.seat === seat ? row.points : 0), 0),
      0,
    );
    const winner = focus?.score.winnerTeam ?? null;
    const role = focus === null || winner === null ? undefined : winner === teamOfSeat(seat) ? "wins" : "loses";
    return (
      <article className="conteo-seat" data-area={area} data-role={role}>
        <header>
          <strong>{seat === seats.me ? "Tú" : state.seats[seat]?.name ?? `Asiento ${seat}`}</strong>
          <span className="conteo-jugada">{jugadaChip(cards)}</span>
          {gain > 0 ? (
            <span key={gain} className="conteo-gain">
              +{gain}
            </span>
          ) : null}
          {ready.has(seat) ? (
            <span className="conteo-ready" role="img" aria-label="Listo">
              <Icon name="check" />
            </span>
          ) : null}
        </header>
        <div className="conteo-cards">
          {sortHand(cards).map((card) => (
            <SpanishCard key={cardKey(card)} card={card} />
          ))}
        </div>
      </article>
    );
  };

  return (
    <div
      className="conteo-overlay"
      onClick={() => {
        setShown(paid.length);
        setEnded(true);
      }}
    >
      <header className="hud">
        {side(myTeam)}
        <button
          className="icon-btn"
          type="button"
          aria-label="Ayuda y opciones"
          onClick={(event) => {
            event.stopPropagation();
            onHelp();
          }}
        >
          <Icon name="menu" />
        </button>
        {side(theirTeam, true)}
      </header>

      <section className="conteo-table">
        {hand(seats.partner, "partner")}
        {hand(seats.left, "left")}
        {hand(seats.right, "right")}
        {hand(seats.me, "me")}
      </section>

      <section className="conteo-felt">
        <div className="conteo-lances">
          {steps.map((step) => {
            const { winnerTeam, points } = step.score;
            const revealed = ended || collected.includes(step);
            return (
              <button
                key={step.lance}
                className="conteo-lance"
                type="button"
                disabled={!ended}
                aria-pressed={focus?.lance === step.lance}
                data-side={revealed && winnerTeam !== null ? (winnerTeam === myTeam ? "us" : "them") : undefined}
                onClick={(event) => {
                  event.stopPropagation();
                  setPicked(picked === step.lance ? null : step.lance);
                }}
              >
                <span>{lanceLabel(step.lance)}</span>
                <strong>{!revealed ? "·" : winnerTeam === null ? "—" : points > 0 ? `+${points}` : "Órdago"}</strong>
                <em>{revealed && winnerTeam !== null ? sideName(winnerTeam, myTeam) : ""}</em>
                <small>{revealed ? splitText(step.score) : ""}</small>
              </button>
            );
          })}
        </div>
        <p className="conteo-reason" aria-live="polite" data-win={ended && focus === null && summary.juegoWinner !== null}>
          {focus ? focus.score.reason : ended ? closingText(state, summary, myTeam) : "Enseñamos cartas…"}
        </p>
      </section>

      <button
        className="btn btn-gold conteo-cta"
        type="button"
        disabled={!finished && (waiting || !state.legalActions.includes("next_round"))}
        onClick={(event) => {
          event.stopPropagation();
          if (finished) {
            onNewMatch();
            return;
          }
          setSent(true);
          onNext();
        }}
      >
        {finished
          ? "Nueva partida"
          : waiting
            ? `Esperando al resto (${state.readyForNext.length}/${connected})…`
            : "Siguiente mano"}
      </button>
    </div>
  );
}

function stepsOf(summary: RoundSummary): Step[] {
  const last: Step = summary.punto
    ? { lance: "punto", score: summary.punto }
    : { lance: "juego", score: summary.juego ?? NOT_PLAYED };
  return [
    { lance: "grande", score: summary.grande },
    { lance: "chica", score: summary.chica },
    { lance: "pares", score: summary.pares },
    last,
  ];
}

const NOT_PLAYED: LanceScore = {
  winnerTeam: null,
  points: 0,
  detail: "No jugado",
  betPoints: 0,
  handPoints: 0,
  handBreakdown: [],
  deje: false,
  wonByMano: false,
  reason: "No jugado",
};

/** Bet and hands apart, so it is plain that a bet does not replace what the cards are worth. */
function splitText({ points, handPoints, betPoints, deje }: LanceScore): string {
  const fromBet = points - handPoints;
  if (fromBet <= 0 || handPoints <= 0) return "";
  return `${deje && betPoints === 0 ? "Deje" : "Envite"} ${fromBet} + ${handPoints}`;
}

function closingText(state: ClientRoomState, summary: RoundSummary, myTeam: 0 | 1): string {
  if (state.winnerTeam !== null) return state.winnerTeam === myTeam ? "¡Ganamos la partida!" : "Ganan la partida";
  if (summary.juegoWinner !== null) return summary.juegoWinner === myTeam ? "¡Juego para nosotros!" : "Juego para ellos";
  return "Toca un lance para ver sus piedras";
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
