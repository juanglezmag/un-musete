import { useEffect, useRef, useState } from "react";

const HOLD_MS = 700;

type HoldButtonProps = {
  label: string;
  disabled?: boolean;
  onConfirm: () => void;
};

/** Hold to confirm. Keyboard and screen readers, which cannot hold, press twice instead. */
export function HoldButton({ label, disabled = false, onConfirm }: HoldButtonProps) {
  const timer = useRef<number | undefined>(undefined);
  const hintTimer = useRef<number | undefined>(undefined);
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);

  const release = () => {
    window.clearTimeout(timer.current);
    setHolding(false);
  };

  const showHint = () => {
    setHint(true);
    window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHint(false), 1800);
  };

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(hintTimer.current);
    },
    [],
  );

  return (
    <button
      className="btn btn-alert hold-btn"
      type="button"
      disabled={disabled}
      data-holding={holding}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        window.clearTimeout(timer.current);
        setHolding(true);
        timer.current = window.setTimeout(() => {
          setHolding(false);
          setHint(false);
          onConfirm();
        }, HOLD_MS);
      }}
      onPointerUp={() => {
        if (holding) showHint();
        release();
      }}
      onPointerLeave={release}
      onPointerCancel={release}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        if (event.detail !== 0) return;
        if (hint) onConfirm();
        else showHint();
      }}
    >
      <span className="hold-fill" aria-hidden="true" />
      <span className="hold-label">{hint ? "Mantén pulsado" : label}</span>
    </button>
  );
}
