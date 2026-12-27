import { useCallback, useEffect, useMemo, useState } from "react";
import type { BetActionType, ClientRoomState, Seat, SeatPlayer } from "@mus/shared";
import { BetPicker } from "../components/BetPicker.js";
import { CameraTile } from "../components/CameraTile.js";
import { Garbanzos } from "../components/Garbanzos.js";
import { SpanishCard } from "../components/SpanishCard.js";
import type { PeerLinkState } from "../hooks/usePeerMesh.js";
import { clampAmount, lanceLabel, relativeSeats } from "../lib/format.js";
import { Conteo } from "./Conteo.js";

type MesaProps = {
  state: ClientRoomState;
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  peerStates: Record<string, PeerLinkState>;
  videoEnabled: boolean;
  audioEnabled: boolean;
  onToggleVideo: () => void;
  onToggleAudio: () => void;
  onMus: (mus: boolean) => void;
  onDiscard: (indices: number[]) => void;
  onBet: (action: BetActionType, amount?: number) => void;
  onNext: (roundNumber: number) => void;
  onNewMatch: () => void;
  nextLocked?: boolean;
};

export function Mesa({
  state,
  localStream,
  remoteStreams,
  peerStates,
  videoEnabled,
  audioEnabled,
  onToggleVideo,
  onToggleAudio,
  onMus,
  onDiscard,
  onBet,
  onNext,
  onNewMatch,
  nextLocked = false,
}: MesaProps) {
  const [selected, setSelected] = useState<number[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerAmount, setPickerAmount] = useState(2);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const markAudioBlocked = useCallback(() => setAudioBlocked(true), []);
  const seats = relativeSeats(state.mySeat);
  const myTurn = state.turnSeat !== null && state.turnSeat === state.mySeat;
  const discarding = state.legalActions.includes("discard");
  const scoring = state.phase === "scoring" || state.phase === "finished" || Boolean(state.roundSummary);
  const turnName = state.turnSeat !== null ? state.seats[state.turnSeat]?.name ?? "…" : null;
  const lanceName = lanceLabel(state.lance ?? state.phase);
  const bet = state.betState;
  const currentStake = bet?.currentStake ?? 0;
  const dejePoints = bet?.dejePoints ?? 0;
  const minAmount = bet?.minAmount ?? 2;
  const maxAmount = bet?.maxAmount ?? 39;
  const raising = currentStake > 0;
  const canEnvido = state.legalActions.includes("envido") && maxAmount >= minAmount;
  const facingBet = state.legalActions.includes("quiero") || state.legalActions.includes("no_quiero");
  const myTeam = state.mySeat === null ? 0 : ((state.mySeat % 2) as 0 | 1);
  const timeoutSeconds = useTimeoutSeconds(state.turnTimeoutAt);

  const partner = playerAt(state, seats.partner);
  const left = playerAt(state, seats.left);
  const right = playerAt(state, seats.right);
  const me = playerAt(state, seats.me);

  const lancePills = useMemo(() => {
    const last = state.lance === "punto" || state.phase === "punto" ? "punto" : "juego";
    return ["grande", "chica", "pares", last] as const;
  }, [state.lance, state.phase]);

  useEffect(() => {
    if (!canEnvido) setPickerOpen(false);
  }, [canEnvido]);

  useEffect(() => {
    setPickerAmount((current) => clampAmount(current, minAmount, maxAmount));
  }, [minAmount, maxAmount]);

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

  const openPicker = () => {
    setPickerAmount(clampAmount(minAmount, minAmount, maxAmount));
    setPickerOpen(true);
  };

  const confirmPicker = () => {
    const amount = clampAmount(pickerAmount, minAmount, maxAmount);
    if (!canEnvido || amount < minAmount || amount > maxAmount) return;
    onBet("envido", amount);
    setPickerOpen(false);
  };

  const unlockAudio = () => {
    const nodes = document.querySelectorAll<HTMLMediaElement>("[data-remote-media]");
    void Promise.all(
      [...nodes].map((node) =>
        node.play().catch(() => undefined),
      ),
    ).then(() => setAudioBlocked(false));
  };

  const defaultAmount = clampAmount(2, minAmount, maxAmount);

  return (
    <main className={`screen mesa-screen${pickerOpen && canEnvido ? " is-picking" : ""}`}>
      <section className="camera-zone">
        <CameraTile
          player={left}
          stream={left ? remoteStreams[left.playerId] : null}
          mano={state.manoSeat === seats.left}
          timeoutSeconds={timeoutFor(left, timeoutSeconds)}
          linkState={left ? peerStates[left.playerId] ?? "connecting" : null}
          onAutoplayBlocked={markAudioBlocked}
        />
        <CameraTile
          player={partner}
          stream={partner ? remoteStreams[partner.playerId] : null}
          mano={state.manoSeat === seats.partner}
          partner
          timeoutSeconds={timeoutFor(partner, timeoutSeconds)}
          linkState={partner ? peerStates[partner.playerId] ?? "connecting" : null}
          onAutoplayBlocked={markAudioBlocked}
        />
        <CameraTile
          player={right}
          stream={right ? remoteStreams[right.playerId] : null}
          mano={state.manoSeat === seats.right}
          timeoutSeconds={timeoutFor(right, timeoutSeconds)}
          linkState={right ? peerStates[right.playerId] ?? "connecting" : null}
          onAutoplayBlocked={markAudioBlocked}
        />
        <div className="self-pip">
          <CameraTile
            player={me ? { ...me, video: videoEnabled, audio: audioEnabled } : null}
            stream={localStream}
            mano={state.manoSeat === seats.me}
            compact
            muted
            emptyLabel="Tú"
            timeoutSeconds={timeoutFor(me, timeoutSeconds)}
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

      {audioBlocked ? (
        <button className="btn btn-gold audio-unlock" type="button" onClick={unlockAudio}>
          Activar audio
        </button>
      ) : null}

      <section className="tapete">
        <div className="scoreboard">
          <div>
            <p className="eyebrow">{myTeam === 0 ? "Oros · tú" : "Oros"}</p>
            <p className="score-num">{state.scores.piedras[0]}</p>
            <p className="score-games">Juegos {state.scores.juegos[0]}/3</p>
          </div>
          <Garbanzos size="sm" />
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
              {currentStake > 0 ? ` · Envido ${currentStake}` : ""}
              {bet?.isOrdago ? " · Órdago" : ""}
            </strong>
            <p>
              {myTurn
                ? "Te toca hablar"
                : turnName
                  ? `Habla ${turnName}`
                  : state.phase === "discard"
                    ? "Descartes de la mano"
                    : "Esperando la mesa"}
              {facingBet && dejePoints > 0 ? ` · No quiero cede ${dejePoints}` : ""}
            </p>
          </div>
          {timeoutSeconds !== null ? (
            <span className="badge badge-timeout">Auto-paso en {timeoutSeconds}s</span>
          ) : myTurn ? (
            <span className="badge badge-turn">Tu turno</span>
          ) : null}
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

        {pickerOpen && canEnvido ? (
          <BetPicker
            raising={raising}
            currentStake={currentStake}
            minAmount={minAmount}
            maxAmount={maxAmount}
            amount={pickerAmount}
            onAmount={setPickerAmount}
            onConfirm={confirmPicker}
            onClose={() => setPickerOpen(false)}
          />
        ) : null}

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
          {canEnvido && !raising ? (
            <>
              <button className="btn btn-gold" type="button" onClick={() => onBet("envido", defaultAmount)}>
                Envido {defaultAmount}
              </button>
              <button className="btn btn-ghost" type="button" onClick={openPicker}>
                Otro envite
              </button>
            </>
          ) : null}
          {canEnvido && raising ? (
            <>
              <button className="btn btn-gold" type="button" onClick={() => onBet("envido", defaultAmount)}>
                +{defaultAmount}
              </button>
              <button className="btn btn-ghost" type="button" onClick={openPicker}>
                Subir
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
      </section>

      {scoring ? (
        <Conteo
          state={state}
          onNext={() => onNext(state.roundNumber)}
          onNewMatch={onNewMatch}
          nextLocked={nextLocked}
        />
      ) : null}
    </main>
  );
}

function playerAt(state: ClientRoomState, seat: Seat): SeatPlayer | null {
  return state.seats[seat] ?? null;
}

function timeoutFor(player: SeatPlayer | null, timeoutSeconds: number | null): number | null {
  if (timeoutSeconds === null || !player || player.connected) return null;
  return timeoutSeconds;
}

function useTimeoutSeconds(turnTimeoutAt: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (turnTimeoutAt === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [turnTimeoutAt]);

  if (turnTimeoutAt === null) return null;
  return Math.max(0, Math.ceil((turnTimeoutAt - now) / 1000));
}
