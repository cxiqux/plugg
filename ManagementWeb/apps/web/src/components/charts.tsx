'use client';

/**
 * Gráficos do dashboard em SVG puro (regras do skill de dataviz):
 * colunas de até 24px com ponta arredondada de 4px, grade em linha fina, rótulo só
 * no destaque, dica ao passar o mouse e alternativa em tabela.
 */
import { connectorStatusLabel, connectorStatusOrder, type ConnectorStatus } from '@plugga/core';
import { useState, type ReactNode } from 'react';
import { cn } from './ui';
import { useElementWidth } from '@/lib/hooks';

/** Cores dos estados OCPP do conector; os pausados e o finalizando ficam na família do âmbar. */
export const STATUS_MARK: Record<ConnectorStatus, string> = {
  charging: '#8FB3FF',
  suspended_ev: '#F2B544',
  suspended_evse: '#E8C47A',
  finishing: '#D9A54A',
  preparing: '#5FD3E6',
  available: '#C6F432',
  reserved: '#B79CFF',
  faulted: '#FF7A6B',
  unavailable: '#6B6B66',
};

/** Barra segmentada: um todo (os conectores) dividido por estado, com legenda e contagem. */
export function StatusBar({ counts }: { counts: Partial<Record<ConnectorStatus, number>> }) {
  const n = (s: ConnectorStatus) => counts[s] ?? 0;
  const total = connectorStatusOrder.reduce((acc, s) => acc + n(s), 0);
  const parts = connectorStatusOrder.filter((s) => n(s) > 0);
  if (!total) return <p className="text-sm text-muted">Nenhum conector cadastrado.</p>;
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((s) => `${connectorStatusLabel[s]}: ${n(s)}`).join(', ')}>
        {parts.map((s) => (
          <div key={s} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(n(s) / total) * 100}%`, background: STATUS_MARK[s] }} title={`${connectorStatusLabel[s]}: ${n(s)}`} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
        {parts.map((s) => (
          <li key={s} className="flex items-center gap-2 text-[13px]">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: STATUS_MARK[s] }} aria-hidden />
            <span className="text-slate">{connectorStatusLabel[s]}</span>
            <span className="tnum ml-auto font-semibold text-ink">{n(s)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface Column {
  key: string;
  label: string;
  /** Rótulo curto para quando a coluna é estreita (celular). */
  shortLabel?: string;
  value: number;
  /** Linhas extras da dica (já formatadas). */
  details?: { label: string; value: string }[];
}

/** Colunas de uma série só. O título do cartão diz o que é; sem caixa de legenda. */
export function ColumnChart({
  data,
  format,
  axisFormat,
  highlightKey,
  height = 180,
  tableCaption,
  keyLabel = 'Dia',
}: {
  data: Column[];
  format: (v: number) => string;
  axisFormat: (v: number) => string;
  highlightKey?: string;
  height?: number;
  tableCaption: string;
  /** Cabeçalho da primeira coluna da tabela alternativa. */
  keyLabel?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const [boxRef, boxWidth] = useElementWidth<HTMLDivElement>();
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = niceStep(max / 3);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const W = Math.max(280, boxWidth || 640);
  const H = height;
  const padL = W < 420 ? 48 : 56;
  const padB = 26;
  const padT = 18;
  const plotW = W - padL - 8;
  const plotH = H - padB - padT;
  const band = plotW / data.length;
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const peak = data.reduce((acc, d, i) => (d.value > (data[acc]?.value ?? -1) ? i : acc), 0);

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button className="text-xs font-medium text-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => setAsTable((v) => !v)}>
          {asTable ? 'Ver gráfico' : 'Ver como tabela'}
        </button>
      </div>
      {asTable ? (
        <table className="w-full text-sm">
          <caption className="sr-only">{tableCaption}</caption>
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1.5 font-medium">{keyLabel}</th>
              <th className="py-1.5 text-right font-medium">Valor</th>
              {data[0]?.details?.map((d) => (
                <th key={d.label} className="py-1.5 text-right font-medium">
                  {d.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.key} className="border-t border-line">
                <td className="py-1.5">{d.label}</td>
                <td className="tnum py-1.5 text-right">{format(d.value)}</td>
                {d.details?.map((x) => (
                  <td key={x.label} className="tnum py-1.5 text-right">
                    {x.value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative" ref={boxRef}>
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full" role="img" aria-label={tableCaption} onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W - 8} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
                <text x={padL - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-muted text-[11px]">
                  {axisFormat(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = padL + band * i + band / 2;
              const h = Math.max(0, y(0) - y(d.value));
              const r = Math.min(4, h);
              const x0 = cx - barW / 2;
              const y0 = y(d.value);
              const emphasized = d.key === highlightKey || hover === i;
              return (
                <g key={d.key} onMouseEnter={() => setHover(i)}>
                  <rect x={padL + band * i} y={padT} width={band} height={plotH} fill="transparent" />
                  {h > 0 && (
                    <path
                      d={`M${x0},${y(0)} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + barW - r} Q${x0 + barW},${y0} ${x0 + barW},${y0 + r} V${y(0)} Z`}
                      fill="var(--brand)"
                      opacity={hover === null || emphasized ? 1 : 0.35}
                    />
                  )}
                  {(d.key === highlightKey || i === peak) && hover === null && (
                    <text
                      x={cx + 44 > W ? cx + barW / 2 : cx - 44 < padL ? cx - barW / 2 : cx}
                      y={y0 - 6}
                      textAnchor={cx + 44 > W ? 'end' : cx - 44 < padL ? 'start' : 'middle'}
                      className="tnum fill-ink text-[11px] font-semibold"
                    >
                      {format(d.value)}
                    </text>
                  )}
                  <text x={cx} y={H - 8} textAnchor="middle" className={cn('text-[11px]', d.key === highlightKey ? 'fill-ink font-semibold' : 'fill-muted')}>
                    {band < 64 ? (d.shortLabel ?? d.label) : d.label}
                  </text>
                </g>
              );
            })}
          </svg>
          {hover !== null && data[hover] && (
            <Tooltip left={`${((padL + band * hover + band / 2) / W) * 100}%`}>
              <p className="font-medium">{data[hover].label}</p>
              <p className="tnum">{format(data[hover].value)}</p>
              {data[hover].details?.map((x) => (
                <p key={x.label} className="tnum text-muted">
                  {x.label}: {x.value}
                </p>
              ))}
            </Tooltip>
          )}
        </div>
      )}
    </div>
  );
}

function Tooltip({ left, children }: { left: string; children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs whitespace-nowrap text-ink shadow-lg" style={{ left }}>
      {children}
    </div>
  );
}

function niceStep(raw: number): number {
  const exp = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const f = raw / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
}

/**
 * Curva de área de uma série só (o faturamento por hora do Painel, como no protótipo):
 * linha e preenchimento na cor da marca, grade fina, hora no eixo e dica ao passar o mouse.
 */
export function AreaChart({
  data,
  format,
  height = 180,
  caption,
}: {
  data: { key: string; label: string; value: number }[];
  format: (v: number) => string;
  height?: number;
  caption: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [boxRef, boxWidth] = useElementWidth<HTMLDivElement>();
  const W = Math.max(280, boxWidth || 640);
  const H = height;
  const padX = 12;
  const padT = 12;
  const padB = 24;
  const plotW = W - padX * 2;
  const plotH = H - padT - padB;
  const max = Math.max(1, ...data.map((d) => d.value));
  const x = (i: number) => padX + (data.length < 2 ? plotW / 2 : (i / (data.length - 1)) * plotW);
  const y = (v: number) => padT + plotH - (v / max) * plotH * 0.9;
  // Curva suave (Catmull-Rom para Bézier), sem passar abaixo do zero.
  const pts = data.map((d, i) => [x(i), y(d.value)] as const);
  let line = pts.length ? `M${pts[0]![0]},${pts[0]![1]}` : '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, Math.min(y(0), p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, Math.min(y(0), p2[1] - (p3[1] - p1[1]) / 6)];
    line += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  const area = pts.length ? `${line} L${pts[pts.length - 1]![0]},${y(0)} L${pts[0]![0]},${y(0)} Z` : '';
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(plotW / 64))));
  const h = hover !== null ? data[hover] : null;

  return (
    <div className="relative" ref={boxRef}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="block max-w-full"
        role="img"
        aria-label={`${caption}: ${data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - box.left) / box.width) * W;
          const i = data.length < 2 ? 0 : Math.round(((px - padX) / plotW) * (data.length - 1));
          setHover(Math.max(0, Math.min(data.length - 1, i)));
        }}
      >
        <defs>
          <linearGradient id="area-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--brand)" stopOpacity={0.05} />
          </linearGradient>
        </defs>
        <line x1={padX} x2={W - padX} y1={y(0)} y2={y(0)} stroke="var(--line)" strokeWidth={1} />
        {area && <path d={area} fill="url(#area-fill)" />}
        {line && <path d={line} fill="none" stroke="var(--brand)" strokeWidth={2.5} strokeLinejoin="round" />}
        {data.map((d, i) =>
          i % every === 0 || i === data.length - 1 ? (
            <text key={d.key} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} className="fill-muted text-[11px]">
              {d.label}
            </text>
          ) : null,
        )}
        {h && hover !== null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={y(0)} stroke="var(--line-strong)" strokeWidth={1} />
            <circle cx={x(hover)} cy={y(h.value)} r={4} fill="var(--brand)" stroke="var(--paper)" strokeWidth={2} />
          </>
        )}
      </svg>
      {h && hover !== null && (
        <Tooltip left={`${(x(hover) / W) * 100}%`}>
          <p className="font-medium">{h.label}</p>
          <p className="tnum">{format(h.value)}</p>
        </Tooltip>
      )}
    </div>
  );
}

/** Ranking em barras horizontais (nomes longos, como estações), do maior para o menor. */
export function RankBars({ data, format, empty }: { data: { key: string; label: string; value: number; hint?: string }[]; format: (v: number) => string; empty: string }) {
  const max = Math.max(0, ...data.map((d) => d.value));
  if (!data.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ol className="flex flex-col gap-3">
      {data.map((d) => (
        <li key={d.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1">
          <span className="truncate text-sm text-ink">{d.label}</span>
          <span className="tnum text-sm font-semibold text-ink">{format(d.value)}</span>
          <span className="col-span-2 h-2 overflow-hidden rounded-full bg-ink/8" aria-hidden>
            <span className="block h-full rounded-full bg-brand" style={{ width: max && d.value > 0 ? `${Math.max(2, (d.value / max) * 100)}%` : '0%' }} />
          </span>
          {d.hint && <span className="col-span-2 text-xs text-muted">{d.hint}</span>}
        </li>
      ))}
    </ol>
  );
}
