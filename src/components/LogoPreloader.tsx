export function LogoPreloader({ size = 80 }: { size?: number }) {
  const markSize = Math.round(size * 0.8);
  const strokeInset = 2;
  const rectSize = size - strokeInset * 2;
  const rx = Math.round(size * 0.25);

  return (
    <div
      className="home-logo-loader"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        className="home-logo-loader__ring"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        fill="none"
      >
        <rect
          x={strokeInset}
          y={strokeInset}
          width={rectSize}
          height={rectSize}
          rx={rx}
          className="home-logo-loader__track"
          strokeWidth="1.75"
        />
        <rect
          x={strokeInset}
          y={strokeInset}
          width={rectSize}
          height={rectSize}
          rx={rx}
          pathLength={100}
          className="home-logo-loader__stroke"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/icon.svg"
        alt=""
        width={markSize}
        height={markSize}
        aria-hidden="true"
        className="home-logo-loader__mark"
        style={{
          width: markSize,
          height: markSize,
          borderRadius: Math.round(markSize * 0.22),
        }}
      />
    </div>
  );
}
