'use client';

import QRCode from 'qrcode';
import { useMemo } from 'react';

/** QR em SVG, síncrono (o mesmo pacote `qrcode` do AppMotorista). */
export function Qr({ value, size = 160, color = '#121212', background = '#FFFFFF', label }: { value: string; size?: number; color?: string; background?: string; label?: string }) {
  const path = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const n = qr.modules.size;
    const d: string[] = [];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (qr.modules.get(x, y)) d.push(`M${x + 2} ${y + 2}h1v1h-1z`);
      }
    }
    return { d: d.join(''), n: n + 4 };
  }, [value]);

  return (
    <svg width={size} height={size} viewBox={`0 0 ${path.n} ${path.n}`} role="img" aria-label={label ?? 'QR code'} shapeRendering="crispEdges">
      <rect width={path.n} height={path.n} fill={background} />
      <path d={path.d} fill={color} />
    </svg>
  );
}
