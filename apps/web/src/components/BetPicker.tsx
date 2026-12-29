import { clampAmount, legalPresets, OPENING_PRESETS, RAISE_PRESETS } from "../lib/format.js";

type BetPickerProps = {
  raising: boolean;
  currentStake: number;
  minAmount: number;
  maxAmount: number;
  amount: number;
  onAmount: (amount: number) => void;
  onConfirm: () => void;
  onClose: () => void;
};

export function BetPicker({
  raising,
  currentStake,
  minAmount,
  maxAmount,
  amount,
  onAmount,
  onConfirm,
  onClose,
}: BetPickerProps) {
  const presets = legalPresets(raising ? RAISE_PRESETS : OPENING_PRESETS, minAmount, maxAmount);
  const clamped = clampAmount(amount, minAmount, maxAmount);
  const resultingStake = raising ? currentStake + clamped : clamped;
  const confirmLabel = raising ? `Subir +${clamped} → ${resultingStake}` : `Envidar ${clamped}`;

  return (
    <div className="bet-picker" role="dialog" aria-label={raising ? "Elegir subida" : "Elegir envite"}>
      <div className="bet-picker-head">
        <p className="eyebrow">{raising ? "Subir envite" : "Elegir envite"}</p>
        <button className="bet-picker-close" type="button" onClick={onClose} aria-label="Cerrar">
          Cerrar
        </button>
      </div>

      {presets.length > 0 ? (
        <div className="bet-presets">
          {presets.map((preset) => {
            const selected = preset === clamped;
            const label = raising ? `+${preset} → ${currentStake + preset}` : String(preset);
            return (
              <button
                key={preset}
                className={`bet-chip${selected ? " is-selected" : ""}`}
                type="button"
                onClick={() => onAmount(preset)}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="bet-stepper">
        <button
          className="bet-step"
          type="button"
          onClick={() => onAmount(clampAmount(clamped - 1, minAmount, maxAmount))}
          disabled={clamped <= minAmount}
          aria-label="Bajar cantidad"
        >
          −
        </button>
        <span className="bet-step-value mono">{clamped}</span>
        <button
          className="bet-step"
          type="button"
          onClick={() => onAmount(clampAmount(clamped + 1, minAmount, maxAmount))}
          disabled={clamped >= maxAmount}
          aria-label="Subir cantidad"
        >
          +
        </button>
      </div>

      {raising ? (
        <p className="bet-result">
          Queda en <strong className="mono">{resultingStake}</strong>
        </p>
      ) : (
        <p className="bet-result">
          Envite de <strong className="mono">{clamped}</strong>
        </p>
      )}

      <button className="btn btn-gold btn-small bet-confirm" type="button" onClick={onConfirm}>
        {confirmLabel}
      </button>
    </div>
  );
}
