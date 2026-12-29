import { TARGET_JUEGOS, TARGET_PIEDRAS } from "@mus/shared";

type ScoreSideProps = {
  name: string;
  piedras: number;
  juegos: number;
  /** Piedras won right now; replays the pop each time `popKey` changes. */
  gain?: number;
  popKey?: number;
  mirrored?: boolean;
};

export function ScoreSide({ name, piedras, juegos, gain = 0, popKey = 0, mirrored = false }: ScoreSideProps) {
  const progress = Math.min(1, piedras / TARGET_PIEDRAS);
  return (
    <div className={`score-side${mirrored ? " is-mirrored" : ""}`}>
      <div className="score-line">
        <span className="score-name">{name}</span>
        <span className="score-juegos" role="img" aria-label={`${juegos} de ${TARGET_JUEGOS} juegos`}>
          {Array.from({ length: TARGET_JUEGOS }, (_, index) => (
            <i key={index} data-won={index < juegos} />
          ))}
        </span>
      </div>
      <div className="score-value">
        <strong key={popKey} className={gain > 0 ? "is-popping" : undefined}>
          {piedras}
        </strong>
        {gain > 0 ? (
          <em key={`gain-${popKey}`} className="score-gain">
            +{gain}
          </em>
        ) : null}
      </div>
      <span className="score-bar" aria-hidden="true">
        <i style={{ transform: `scaleX(${progress})` }} />
      </span>
    </div>
  );
}
