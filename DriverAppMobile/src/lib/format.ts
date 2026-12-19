/** Dinheiro trafega em centavos (bigint no banco). */
export function money(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function kwh(wh: number) {
  return `${(wh / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} kWh`;
}

export function kw(powerW: number) {
  return `${Math.round(powerW / 1000)} kW`;
}

export function duration(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}min`;
  if (m > 0) return `${m} min`;
  return `${sec}s`;
}

export function clock(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function date(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

export function dateTime(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function co2Kg(energyWh: number, factorGPerKwh: number) {
  const kg = (energyWh * factorGPerKwh) / 1000 / 1000;
  return `${kg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg`;
}

/** Gramas de CO₂ → "1,2 kg" (abaixo de 1 kg, em gramas). */
export function co2FromGrams(g: number) {
  return g < 1000 ? `${Math.round(g)} g` : `${(g / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg`;
}
