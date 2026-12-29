import { useCallback, useEffect, useState, type CSSProperties } from "react";
import type { BetActionType, ClientRoomState, Lance, Seat } from "@mus/shared";
import { teamOfSeat } from "@mus/shared";
import { BetPicker } from "../components/BetPicker.js";
import { CameraTile } from "../components/CameraTile.js";
import { HelpSheet } from "../components/HelpSheet.js";
import { HoldButton } from "../components/HoldButton.js";
import { Icon } from "../components/Icon.js";
import { MediaButtons } from "../components/MediaButtons.js";
import { ScoreSide } from "../components/ScoreSide.js";
import { SpanishCard } from "../components/SpanishCard.js";
import { useActionLock } from "../hooks/useActionLock.js";
import type { PeerLinkState } from "../hooks/usePeerMesh.js";
import { useSeatCalls } from "../hooks/useSeatCalls.js";
import { cardKey, clampAmount, jugadaChip, lanceLabel, relativeSeats, sortHand } from "../lib/format.js";
import { sound, unlockSound } from "../lib/sound.js";
import { Conteo } from "./Conteo.js";

type MesaProps = {
  state: ClientRoomState;
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  peerStates: Record<string, PeerLinkState>;
  videoEnabled: boolean;
  audioEnabled: boolean;
  error: unknown;
  onToggleVideo: () => void;
  onToggleAudio: () => void;
  onMus: (mus: boolean) => void;
  onDiscard: (indices: number[]) => void;
  onBet: (action: BetActionType, amount?: number) => void;
  onNext: (roundNumber: number) => void;
  onNewMatch: () => void;
  onLeave: () => void;
};

export function Mesa({
  state,
  localStream,
  remoteStreams,
  peerStates,
  videoEnabled,
  audioEnabled,
  error,
  onToggleVideo,
  onToggleAudio,
  onMus,
  onDiscard,
  onBet,
  onNext,
  onNewMatch,
  onLeave,
}: MesaProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerAmount, setPickerAmount] = useState(2);
  // The stake when the picker opened, so its text does not change while it slides away.
  const [pickerStake, setPickerStake] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const markAudioBlocked = useCallback(() => setAudioBlocked(true), []);
  const closePicker = useCallback(() => setPickerOpen(false), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);
  const { sending, run } = useActionLock(state, error);
  const calls = useSeatCalls(state);
  const timeoutSeconds = useTimeoutSeconds(state.turnTimeoutAt);

  const seats = relativeSeats(state.mySeat);
  const myTeam = teamOfSeat(seats.me);
  const theirTeam = myTeam === 0 ? 1 : 0;
  const can = (action: string) => state.legalActions.includes(action);
  const myTurn = state.turnSeat !== null && state.turnSeat === state.mySeat;
  const discarding = can("discard");
  const scoring = state.roundSummary !== null;
  const active = !scoring && (myTurn || discarding);
  const bet = state.betState;
  const currentStake = bet?.currentStake ?? 0;
  const minAmount = bet?.minAmount ?? 2;
  const maxAmount = bet?.maxAmount ?? 39;
  const canEnvido = can("envido") && maxAmount >= minAmount;
  const facingBet = can("quiero");
  const ordago = Boolean(bet?.isOrdago && bet.pendingResponse);
  const me = state.seats[seats.me] ?? null;
  const hand = sortHand(state.myHand);

  useEffect(() => {
    if (!canEnvido) setPickerOpen(false);
  }, [canEnvido]);

  useEffect(() => {
    if (!discarding) setSelected([]);
  }, [discarding]);

  useEffect(() => {
    if (active) sound.turn();
  }, [active, state.phase]);

  useEffect(() => {
    if (ordago) sound.ordago();
  }, [ordago]);

  useEffect(() => {
    if (state.phase === "mus") sound.deal(4);
  }, [state.phase, state.roundNumber]);

  const toggleCard = (key: string) => {
    setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  };

  const submitDiscard = () => {
    const indices = state.myHand.flatMap((card, index) => (selected.includes(cardKey(card)) ? [index] : []));
    if (indices.length > 0) run(() => onDiscard(indices));
  };

  const openPicker = () => {
    setPickerAmount(minAmount);
    setPickerStake(currentStake);
    setPickerOpen(true);
  };

  const confirmPicker = () => {
    run(() => {
      onBet("envido", clampAmount(pickerAmount, minAmount, maxAmount));
      setPickerOpen(false);
    });
  };

  const unlockAudio = () => {
    const nodes = document.querySelectorAll<HTMLMediaElement>("[data-remote-media]");
    void Promise.all([...nodes].map((node) => node.play().catch(() => undefined))).then(() => setAudioBlocked(false));
  };

  const tile = (seat: Seat, partner = false) => {
    const player = state.seats[seat] ?? null;
    return (
      <CameraTile
        key={seat}
        player={player}
        partner={partner}
        stream={player ? remoteStreams[player.playerId] : null}
        mano={state.manoSeat === seat}
        turn={!scoring && state.turnSeat === seat}
        call={calls[seat]}
        timeoutSeconds={player && !player.connected ? timeoutSeconds : null}
        linkState={player ? peerStates[player.playerId] ?? "connecting" : null}
        onAutoplayBlocked={markAudioBlocked}
      />
    );
  };

  return (
    <main className="screen mesa-screen" data-ordago={ordago} onPointerDown={unlockSound}>
      <header className="hud">
        <ScoreSide name="Nosotros" piedras={state.scores.piedras[myTeam]} juegos={state.scores.juegos[myTeam]} />
        <button className="icon-btn" type="button" aria-label="Ayuda y opciones" onClick={() => setHelpOpen(true)}>
          <Icon name="menu" />
        </button>
        <ScoreSide
          name="Ellos"
          piedras={state.scores.piedras[theirTeam]}
          juegos={state.scores.juegos[theirTeam]}
          mirrored
        />
      </header>

      <section className="camera-zone">
        {tile(seats.left)}
        {tile(seats.partner, true)}
        {tile(seats.right)}
        {audioBlocked ? (
          <button className="btn btn-gold audio-unlock" type="button" onClick={unlockAudio}>
            Activar audio
          </button>
        ) : null}
      </section>

      <section className="felt">
        <ol className="lance-track">
          {lancesOf(state).map((lance) => (
            <li key={lance} aria-current={state.lance === lance ? "step" : undefined}>
              <strong>{lanceLabel(lance)}</strong>
              <span>{lanceResult(state, lance)}</span>
            </li>
          ))}
        </ol>
        <p className="stake" data-live={currentStake > 0}>
          <span key={`${state.phase}-${currentStake}`}>{stakeText(state, myTeam)}</span>
        </p>
      </section>

      <section className="hand" data-sending={sending} aria-label="Tus cartas">
        {hand.map((card, index) => {
          const key = cardKey(card);
          return (
            <div
              key={`${state.roundNumber}-${key}`}
              className="hand-slot"
              style={{ "--i": index, "--tilt": index - (hand.length - 1) / 2 } as CSSProperties}
            >
              <SpanishCard
                card={card}
                selected={selected.includes(key)}
                onClick={discarding ? () => toggleCard(key) : undefined}
              />
            </div>
          );
        })}
      </section>

      <section className="me-bar" data-active={active}>
        <CameraTile
          player={me ? { ...me, video: videoEnabled, audio: audioEnabled } : null}
          stream={localStream}
          self
          turn={active}
        />
        <div className="me-text" aria-live="polite">
          <strong>{hintText(state, facingBet, discarding, myTurn)}</strong>
          <span>
            {state.manoSeat === state.mySeat ? "Eres mano · " : ""}
            {facingBet && bet ? `Si no quieres, se llevan ${bet.dejePoints}` : jugadaChip(state.myHand)}
          </span>
        </div>
        <MediaButtons
          videoEnabled={videoEnabled}
          audioEnabled={audioEnabled}
          onToggleVideo={onToggleVideo}
          onToggleAudio={onToggleAudio}
        />
      </section>

      <section className="action-bar dock-grid" data-sending={sending}>
        {can("mus") ? (
          <button className="btn btn-quiet" type="button" onClick={() => run(() => onMus(true))}>
            Mus
          </button>
        ) : null}
        {can("no_mus") ? (
          <button className="btn btn-gold" type="button" onClick={() => run(() => onMus(false))}>
            Cortar
          </button>
        ) : null}
        {discarding ? (
          <button className="btn btn-gold is-wide" type="button" onClick={submitDiscard} disabled={selected.length === 0}>
            {selected.length === 0
              ? "Toca las cartas que cambias"
              : `Cambiar ${selected.length} ${selected.length === 1 ? "carta" : "cartas"}`}
          </button>
        ) : null}
        {can("no_quiero") ? (
          <button className="btn btn-quiet" type="button" onClick={() => run(() => onBet("no_quiero"))}>
            No quiero
          </button>
        ) : null}
        {facingBet ? (
          <button className="btn btn-gold" type="button" onClick={() => run(() => onBet("quiero"))}>
            Quiero
          </button>
        ) : null}
        {can("paso") ? (
          <button className="btn btn-quiet" type="button" onClick={() => run(() => onBet("paso"))}>
            Paso
          </button>
        ) : null}
        {canEnvido && !facingBet ? (
          <button className="btn btn-gold" type="button" onClick={() => run(() => onBet("envido", minAmount))}>
            Envidar {minAmount}
          </button>
        ) : null}
        {canEnvido ? (
          <button className="btn btn-quiet" type="button" onClick={openPicker}>
            {facingBet ? "Subir…" : "Envidar más…"}
          </button>
        ) : null}
        {can("ordago") ? <HoldButton label="Órdago" onConfirm={() => run(() => onBet("ordago"))} /> : null}
      </section>

      <BetPicker
        open={pickerOpen && canEnvido}
        currentStake={pickerStake}
        minAmount={minAmount}
        maxAmount={maxAmount}
        amount={pickerAmount}
        onAmount={setPickerAmount}
        onConfirm={confirmPicker}
        onClose={closePicker}
      />
      <HelpSheet open={helpOpen} onClose={closeHelp} onLeave={onLeave} />

      {state.roundSummary ? (
        <Conteo
          key={state.roundNumber}
          state={state}
          summary={state.roundSummary}
          error={error}
          onNext={() => onNext(state.roundNumber)}
          onNewMatch={onNewMatch}
          onHelp={() => setHelpOpen(true)}
        />
      ) : null}
    </main>
  );
}

function lancesOf(state: ClientRoomState): Lance[] {
  return ["grande", "chica", "pares", state.lance === "punto" ? "punto" : "juego"];
}

function lanceResult(state: ClientRoomState, lance: Lance): string {
  if (state.lance === lance) return "Ahora";
  const closed = state.betState?.acceptedBets[lance];
  if (!closed) return "·";
  if (closed.accepted) return `Envite ${closed.amount}`;
  if (closed.rejected) return `Deje ${closed.dejePaid}`;
  return "Sin envite";
}

function stakeText(state: ClientRoomState, myTeam: 0 | 1): string {
  const bet = state.betState;
  if (bet?.isOrdago) return "¡Órdago!";
  if (bet && bet.currentStake > 0) {
    return bet.proposingTeam === myTeam ? `Envidamos ${bet.currentStake}` : `Envidan ${bet.currentStake}`;
  }
  if (state.phase === "mus") return "¿Hay mus?";
  if (state.phase === "discard") return "Descarte";
  return lanceLabel(state.lance);
}

function hintText(state: ClientRoomState, facingBet: boolean, discarding: boolean, myTurn: boolean): string {
  if (discarding) return "¿Qué cartas cambias?";
  if (facingBet) return state.betState?.isOrdago ? "¿Quieres el órdago?" : "¿Quieres?";
  if (myTurn) return "Te toca";
  if (state.phase === "discard") return "Faltan descartes…";
  const name = state.turnSeat === null ? undefined : state.seats[state.turnSeat]?.name;
  return name ? `Habla ${name}…` : "Esperando a la mesa…";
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
