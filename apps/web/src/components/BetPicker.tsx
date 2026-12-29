import { clampAmount, legalPresets, OPENING_PRESETS, RAISE_PRESETS } from "../lib/format.js";
import { Sheet } from "./Sheet.js";

type BetPickerProps = {
  open: boolean;
  currentStake: number;
  minAmount: number;
  maxAmount: number;
  amount: number;
  onAmount: (amount: number) => void;
  onConfirm: () => void;
  onClose: () => void;
};

export function BetPicker({
  open,
  currentStake,
  minAmount,
  maxAmount,
  amount,
  onAmount,
  onConfirm,
  onClose,
}: BetPickerProps) {
  const raising = currentStake > 0;
  const presets = legalPresets(raising ? RAISE_PRESETS : OPENING_PRESETS, minAmount, maxAmount);
  const clamped = clampAmount(amount, minAmount, maxAmount);
  const total = currentStake + clamped;

  return (
    <Sheet open={open} title={raising ? "¿Cuánto subes?" : "¿Cuánto envidas?"} onClose={onClose}>
      <div className="bet-stepper">
        <button
          className="icon-btn"
          type="button"
          onClick={() => onAmount(clampAmount(clamped - 1, minAmount, maxAmount))}
          disabled={clamped <= minAmount}
          aria-label="Bajar cantidad"
        >
          −
        </button>
        <p className="bet-value" aria-live="polite">
          <strong>{raising ? `+${clamped}` : clamped}</strong>
          <span>{raising ? `de ${currentStake} a ${total}` : "piedras"}</span>
        </p>
        <button
          className="icon-btn"
          type="button"
          onClick={() => onAmount(clampAmount(clamped + 1, minAmount, maxAmount))}
          disabled={clamped >= maxAmount}
          aria-label="Subir cantidad"
        >
          +
        </button>
      </div>
      <div className="bet-presets">
        {presets.map((preset) => (
          <button
            key={preset}
            className="bet-chip"
            type="button"
            aria-pressed={preset === clamped}
            onClick={() => onAmount(preset)}
          >
            {raising ? `+${preset}` : preset}
          </button>
        ))}
      </div>
      <button className="btn btn-gold bet-confirm" type="button" onClick={onConfirm}>
        {raising ? `Subir a ${total}` : `Envidar ${clamped}`}
      </button>
    </Sheet>
  );
}
