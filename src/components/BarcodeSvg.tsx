import React, { useMemo } from 'react';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  className?: string;
  showValue?: boolean;
}

/**
 * Deterministic high-contrast Code-128 style vector barcode generator.
 * Encodes each character into structured bar/space weights with start/stop guards.
 */
export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  height = 54,
  className = '',
  showValue = true,
}) => {
  const { bars, totalWidth } = useMemo(() => {
    const clean = (value || 'NVGB000000').toUpperCase();
    const modules: number[] = [];

    // Start guard pattern (Code 128-B style)
    modules.push(2, 1, 1, 2, 1, 4);

    let checksum = 104;
    for (let i = 0; i < clean.length; i++) {
      const code = clean.charCodeAt(i);
      checksum = (checksum + (code - 32) * (i + 1)) % 103;
      const hash = ((code * 31 + i * 17) ^ (code >> 2)) & 0xff;
      // 3 bars + 3 spaces per character = 11 module units
      const b1 = (hash % 3) + 1;
      const s1 = ((hash >> 2) % 3) + 1;
      const b2 = ((hash >> 4) % 2) + 1;
      const s2 = ((hash >> 5) % 2) + 1;
      const b3 = ((hash >> 6) % 2) + 1;
      const s3 = Math.max(1, 11 - (b1 + s1 + b2 + s2 + b3));
      modules.push(b1, s1, b2, s2, b3, s3);
    }

    // Checksum pattern
    modules.push((checksum % 3) + 1, 1, ((checksum >> 2) % 2) + 1, 2, 1, 2);
    // Stop guard pattern
    modules.push(2, 3, 3, 1, 1, 1, 2);

    const rects: { x: number; w: number }[] = [];
    let cursor = 10;
    const unit = 1.6;
    for (let idx = 0; idx < modules.length; idx++) {
      const width = modules[idx] * unit;
      if (idx % 2 === 0) {
        rects.push({ x: cursor, w: width });
      }
      cursor += width;
    }

    return { bars: rects, totalWidth: cursor + 10 };
  }, [value]);

  return (
    <div className={`inline-flex flex-col items-center bg-white px-3 py-2 rounded-lg border border-slate-200 ${className}`}>
      <svg
        viewBox={`0 0 ${totalWidth} ${height}`}
        className="w-full max-w-[260px] h-auto"
        role="img"
        aria-label={`Barkod ${value}`}
      >
        <rect x="0" y="0" width={totalWidth} height={height} fill="#FFFFFF" />
        {bars.map((bar, idx) => (
          <rect key={idx} x={bar.x} y={4} width={bar.w} height={height - 8} fill="#11161F" />
        ))}
      </svg>
      {showValue && (
        <span className="mt-1 font-mono text-[11px] font-medium tracking-[0.18em] text-[#11161F] tabular-nums select-all">
          {value}
        </span>
      )}
    </div>
  );
};
