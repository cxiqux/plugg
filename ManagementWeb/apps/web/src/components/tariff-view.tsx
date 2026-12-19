'use client';

import { daysText, duration, money, type TariffPeriod, type TariffPrices } from '@plugga/core';
import { Badge } from './ui';

/** Ociosidade em uma frase: preço por minuto, tolerância e teto. */
export function idleText(p: TariffPrices): string {
  if (p.idleCents <= 0) return 'Sem cobrança de ociosidade.';
  return `Ociosidade ${money(p.idleCents)}/min depois de ${duration(p.idleGraceSec)} de tolerância, ${p.idleCapCents > 0 ? `teto de ${money(p.idleCapCents)}` : 'sem teto'}.`;
}

/** Uma janela de horário: dias, faixa e os preços que ela troca. */
export function periodText(w: TariffPeriod): string {
  const extra = [w.minuteCents !== undefined ? `${money(w.minuteCents)}/min` : null, w.sessionCents !== undefined ? `${money(w.sessionCents)} por sessão` : null].filter(Boolean);
  return `${daysText(w.days)} ${w.from}–${w.to} · ${money(w.kwhCents)}/kWh${extra.length ? ` · ${extra.join(' · ')}` : ''}`;
}

/** Resumo dos preços de uma tarifa. As janelas trocam o preço pelo horário de início da sessão. */
export function TariffPricesView({ prices: p, periods, compact }: { prices: TariffPrices; periods: TariffPeriod[]; compact?: boolean }) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span>
          <span className={compact ? 'tnum font-semibold' : 'tnum font-display text-xl font-bold'}>{money(p.kwhCents)}</span>
          <span className="text-muted">/kWh</span>
        </span>
        {p.minuteCents ? <span className="text-slate">+ {money(p.minuteCents)}/min de carga</span> : null}
        {p.sessionCents ? <span className="text-slate">+ {money(p.sessionCents)} por sessão</span> : null}
      </div>
      {!compact && <p className="text-slate">{idleText(p)}</p>}
      {periods.length ? (
        <div className="flex flex-wrap gap-1.5">
          {periods.map((w, i) => (
            <Badge key={i} tone="accent" className="whitespace-normal">
              {periodText(w)}
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}
