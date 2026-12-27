import { useMemo, useState } from "react";
import type { BetActionType, ClientRoomState, Seat, SeatPlayer } from "@mus/shared";
import { CameraTile } from "../components/CameraTile.js";
import { Garbanzos } from "../components/Garbanzos.js";
import { SpanishCard } from "../components/SpanishCard.js";
import { lanceLabel, relativeSeats } from "../lib/format.js";
import { Conteo } from "./Conteo.js";

type MesaProps = {
  state: ClientRoomState;
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  videoEnabled: boolean;
  audioEnabled: boolean;
  onToggleVideo: () => void;
  onToggleAudio: () => void;
  onMus: (mus: boolean) => void;
  onDiscard: (indices: number[]) => void;
  onBet: (action: BetActionType, amount?: number) => void;
  onNext: () => void;
  onNewMatch: () => void;
};

export function Mesa({
  state,
  localStream,
  remoteStreams,
  videoEnabled,
  audioEnabled,
  onToggleVideo,
  onToggleAudio,
  onMus,
  onDiscard,
  onBet,
  onNext,
  onNewMatch,
}: MesaProps) {
  const [selected, setSelected] = useState<number[]>([]);
  const [customOpen, setCustomOpen] = useState(false);
  const [customAmount, setCustomAmount] = useState("2");
  const seats = relativeSeats(state.mySeat);
  const myTurn = state.turnSeat !== null && state.turnSeat === state.mySeat;
  const discarding = state.legalActions.includes("discard");
  const scoring = state.phase === "scoring" || state.phase === "finished" || Boolean(state.roundSummary);
  const turnName = state.turnSeat !== null ? state.seats[state.turnSeat]?.name ?? "…" : null;
  const lanceName = lanceLabel(state.lance ?? state.phase);
  const betAmount = state.betState?.amount ?? 0;
  const myTeam = state.mySeat === null ? 0 : ((state.mySeat % 2) as 0 | 1);

  const partner = playerAt(state, seats.partner);
  const left = playerAt(state, seats.left);
  const right = playerAt(state, seats.right);
  const me = playerAt(state, seats.me);

  const lancePills = useMemo(() => {
    const last = state.lance === "punto" || state.phase === "punto" ? "punto" : "juego";
    return ["grande", "chica", "pares", last] as const;
  }, [state.lance, state.phase]);

  const toggleCard = (index: number) => {
    if (!discarding) return;
    setSelected((current) =>
      current.includes(index) ? current.filter((item) => item !== index) : [...current, index],
    );
  };

  const submitDiscard = () => {
    if (selected.length === 0) return;
    onDiscard(selected);
    setSelected([]);
  };

  const submitCustom = () => {
    const amount = Number(customAmount);
    if (!Number.isInteger(amount) || amount < 2) return;
    onBet("envido", amount);
    setCustomOpen(false);
  };

  return (
    <main className="screen mesa-screen">
      <section className="camera-zone">
        <CameraTile
          player={left}
          stream={left ? remoteStreams[left.playerId] : null}
          mano={state.manoSeat === seats.left}
        />
        <CameraTile
          player={partner}
          stream={partner ? remoteStreams[partner.playerId] : null}
          mano={state.manoSeat === seats.partner}
          partner
        />
        <CameraTile
          player={right}
          stream={right ? remoteStreams[right.playerId] : null}
          mano={state.manoSeat === seats.right}
        />
        <div className="self-pip">
          <CameraTile
            player={me ? { ...me, video: videoEnabled, audio: audioEnabled } : null}
            stream={localStream}
            mano={state.manoSeat === seats.me}
            compact
            muted
            emptyLabel="Tú"
          />
          <div className="pip-toggles">
            <button type="button" onClick={onToggleVideo}>
              {videoEnabled ? "Cam" : "Cam off"}
            </button>
            <button type="button" onClick={onToggleAudio}>
              {audioEnabled ? "Mic" : "Mic off"}
            </button>
          </div>
        </div>
      </section>

      <section className="tapete">
        <div className="scoreboard">
          <div>
            <p className="eyebrow">{myTeam === 0 ? "Oros · tú" : "Oros"}</p>
            <p className="score-num">{state.scores.piedras[0]}</p>
            <p className="score-games">Juegos {state.scores.juegos[0]}/3</p>
          </div>
          <Garbanzos size="sm" label="5" />
          <div className="score-right">
            <p className="eyebrow">{myTeam === 1 ? "Copas · tú" : "Copas"}</p>
            <p className="score-num">{state.scores.piedras[1]}</p>
            <p className="score-games">Juegos {state.scores.juegos[1]}/3</p>
          </div>
        </div>

        <div className="lance-strip">
          {lancePills.map((lance) => (
            <span key={lance} className={`lance-pill${state.lance === lance ? " is-active" : ""}`}>
              {lanceLabel(lance)}
            </span>
          ))}
        </div>

        <div className="turn-banner">
          <div>
            <strong>
              {lanceName}
              {betAmount > 0 ? ` · Envido ${betAmount}` : ""}
              {state.betState?.isOrdago ? " · Órdago" : ""}
            </strong>
            <p>
              {myTurn
                ? "Te toca hablar"
                : turnName
                  ? `Habla ${turnName}`
                  : state.phase === "discard"
                    ? "Descartes de la mano"
                    : "Esperando la mesa"}
            </p>
          </div>
          {myTurn ? <span className="badge badge-turn">Tu turno</span> : null}
        </div>
      </section>

      <section className="hand-zone">
        <div className="hand-row">
          {state.myHand.map((card, index) => (
            <SpanishCard
              key={`${card.suit}-${card.rank}-${index}`}
              card={card}
              selectable={discarding}
              selected={selected.includes(index)}
              onClick={() => toggleCard(index)}
            />
          ))}
        </div>

        <div className="action-bar">
          {state.legalActions.includes("mus") ? (
            <button className="btn btn-ghost" type="button" onClick={() => onMus(true)}>
              Mus
            </button>
          ) : null}
          {state.legalActions.includes("no_mus") ? (
            <button className="btn btn-gold" type="button" onClick={() => onMus(false)}>
              Cortar
            </button>
          ) : null}
          {discarding ? (
            <button
              className="btn btn-gold"
              type="button"
              onClick={submitDiscard}
              disabled={selected.length === 0}
            >
              Descartar{selected.length ? ` ${selected.length}` : ""}
            </button>
          ) : null}
          {state.legalActions.includes("no_quiero") ? (
            <button className="btn btn-ghost" type="button" onClick={() => onBet("no_quiero")}>
              No quiero
            </button>
          ) : null}
          {state.legalActions.includes("quiero") ? (
            <button className="btn btn-gold" type="button" onClick={() => onBet("quiero")}>
              Quiero
            </button>
          ) : null}
          {state.legalActions.includes("paso") ? (
            <button className="btn btn-ghost" type="button" onClick={() => onBet("paso")}>
              Paso
            </button>
          ) : null}
          {state.legalActions.includes("envido") ? (
            <>
              <button className="btn btn-gold" type="button" onClick={() => onBet("envido", 2)}>
                {state.betState?.pendingResponse ? "Envido +2" : "Envido 2"}
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => setCustomOpen((open) => !open)}>
                Otra
              </button>
            </>
          ) : null}
          {state.legalActions.includes("ordago") ? (
            <button className="btn btn-alert" type="button" onClick={() => onBet("ordago")}>
              Órdago
            </button>
          ) : null}
          {state.legalActions.length === 0 && !scoring ? (
            <p className="wait-banner compact">Esperando a la mesa…</p>
          ) : null}
        </div>

        {customOpen && state.legalActions.includes("envido") ? (
          <form
            className="custom-envido"
            onSubmit={(event) => {
              event.preventDefault();
              submitCustom();
            }}
          >
            <input
              className="text-input mono"
              inputMode="numeric"
              value={customAmount}
              onChange={(event) => setCustomAmount(event.target.value)}
            />
            <button className="btn btn-gold btn-small" type="submit">
              Envidar
            </button>
          </form>
        ) : null}
      </section>

      {scoring ? <Conteo state={state} onNext={onNext} onNewMatch={onNewMatch} /> : null}
    </main>
  );
}

function playerAt(state: ClientRoomState, seat: Seat): SeatPlayer | null {
  return state.seats[seat] ?? null;
}
