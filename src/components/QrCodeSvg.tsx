interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function QrCodeSvg({ value, size = 144, label }: QrCodeSvgProps) {
  const cells = 21;
  const cellSize = 6;
  const margin = 12;
  const totalSize = cells * cellSize + margin * 2;
  const seed = hashSeed(value);

  const isFinderZone = (r: number, c: number) => {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= cells - 7;
    const inBottomLeft = r >= cells - 7 && c < 7;
    return inTopLeft || inTopRight || inBottomLeft;
  };

  const isCenterLogoZone = (r: number, c: number) => {
    return r >= 8 && r <= 12 && c >= 8 && c <= 12;
  };

  const modules: Array<{ x: number; y: number }> = [];
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      if (isFinderZone(r, c) || isCenterLogoZone(r, c)) continue;
      if (r === 6 || c === 6) {
        if ((r + c) % 2 === 0) modules.push({ x: margin + c * cellSize, y: margin + r * cellSize });
        continue;
      }
      const mix = hashSeed(`${seed}-${r}-${c}`);
      if (mix % 10 < 5) {
        modules.push({ x: margin + c * cellSize, y: margin + r * cellSize });
      }
    }
  }

  const drawFinder = (r0: number, c0: number) => {
    const x = margin + c0 * cellSize;
    const y = margin + r0 * cellSize;
    return (
      <g key={`finder-${r0}-${c0}`}>
        <rect x={x} y={y} width={cellSize * 7} height={cellSize * 7} fill="#142450" />
        <rect
          x={x + cellSize}
          y={y + cellSize}
          width={cellSize * 5}
          height={cellSize * 5}
          fill="#FFFFFF"
        />
        <rect
          x={x + cellSize * 2}
          y={y + cellSize * 2}
          width={cellSize * 3}
          height={cellSize * 3}
          fill="#142450"
        />
      </g>
    );
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${totalSize} ${totalSize}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={label || `QR Code ${value}`}
      className="block"
    >
      <rect width={totalSize} height={totalSize} rx="6" fill="#FFFFFF" />
      {drawFinder(0, 0)}
      {drawFinder(0, cells - 7)}
      {drawFinder(cells - 7, 0)}
      {modules.map((m, idx) => (
        <rect key={idx} x={m.x} y={m.y} width={cellSize} height={cellSize} fill="#142450" />
      ))}
      <rect
        x={margin + 8 * cellSize}
        y={margin + 8 * cellSize}
        width={cellSize * 5}
        height={cellSize * 5}
        rx="4"
        fill="#AE2F26"
      />
      <rect
        x={margin + 9.25 * cellSize}
        y={margin + 9.25 * cellSize}
        width={cellSize * 2.5}
        height={cellSize * 2.5}
        rx="2"
        fill="#FFFFFF"
      />
    </svg>
  );
}
