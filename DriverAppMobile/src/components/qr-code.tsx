import { create } from 'qrcode/lib/core/qrcode';
import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

import { palette } from '@/theme/tokens';

const QUIET = 2; // margem em módulos

/** QR code de verdade (ex.: Pix copia e cola), desenhado em SVG. */
export function QrCode({ value, size = 220 }: { value: string; size?: number }) {
  const { path, total } = useMemo(() => {
    const { modules } = create(value, { errorCorrectionLevel: 'M' });
    let d = '';
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++) {
        if (modules.get(row, col)) d += `M${col + QUIET} ${row + QUIET}h1v1h-1z`;
      }
    }
    return { path: d, total: modules.size + QUIET * 2 };
  }, [value]);

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${total} ${total}`} accessibilityLabel="QR code do Pix">
      <Rect width={total} height={total} fill="#fff" />
      <Path d={path} fill={palette.ink} />
    </Svg>
  );
}
