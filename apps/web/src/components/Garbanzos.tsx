type GarbanzosProps = {
  size?: "lg" | "sm";
  label?: string;
};

export function Garbanzos({ size = "lg", label = "5" }: GarbanzosProps) {
  const stones = Array.from({ length: 8 }, (_, index) => {
    const angle = (index / 8) * Math.PI * 2 - Math.PI / 2;
    const radius = size === "lg" ? 46 : 22;
    return {
      x: 50 + Math.cos(angle) * radius,
      y: 50 + Math.sin(angle) * radius,
    };
  });

  return (
    <div className={`garbanzos garbanzos-${size}`} aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <circle className="garbanzos-ring" cx="50" cy="50" r={size === "lg" ? 46 : 28} />
        {stones.map((stone, index) => (
          <ellipse
            key={index}
            className="garbanzo"
            cx={stone.x}
            cy={stone.y}
            rx={size === "lg" ? 5.2 : 3.4}
            ry={size === "lg" ? 7.2 : 4.6}
            transform={`rotate(${(index / 8) * 360} ${stone.x} ${stone.y})`}
          />
        ))}
        <circle className="garbanzos-core" cx="50" cy="50" r={size === "lg" ? 16 : 11} />
        <text className="garbanzos-label" x="50" y="54" textAnchor="middle">
          {label}
        </text>
      </svg>
    </div>
  );
}
