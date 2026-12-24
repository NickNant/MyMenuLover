import { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
  fgColor?: string;
  margin?: number;
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
}

/**
 * Renders a real, ISO/IEC 18004 standard-compliant scannable QR Code as crisp inline SVG.
 * Uses an unobstructed matrix with a proper quiet zone so iOS/Android cameras and Thai banking apps scan reliably.
 */
export function QrCodeSvg({
  value,
  size = 160,
  label,
  fgColor = '#000000',
  margin = 4,
  errorCorrectionLevel = 'M',
}: QrCodeSvgProps) {
  const { pathD, viewBoxSize } = useMemo(() => {
    const safeValue = value || ' ';
    const qr = QRCode.create(safeValue, { errorCorrectionLevel });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const parts: string[] = [];

    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (data[row * count + col]) {
          parts.push(`M${col + margin},${row + margin}h1v1h-1z`);
        }
      }
    }

    return {
      pathD: parts.join(''),
      viewBoxSize: count + margin * 2,
    };
  }, [value, margin, errorCorrectionLevel]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      shapeRendering="crispEdges"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={label || 'QR Code'}
      className="block max-w-full h-auto"
    >
      <rect width={viewBoxSize} height={viewBoxSize} fill="#FFFFFF" />
      <path d={pathD} fill={fgColor} />
    </svg>
  );
}
