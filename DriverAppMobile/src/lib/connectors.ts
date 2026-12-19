import type { ConnectorStandard } from '@/lib/api/types';

/**
 * Mesma regra da API (DriverAppAPI `src/domain/connectors.ts`).
 * A entrada CCS2 é uma Tipo 2 com dois pinos DC embaixo: o carro CCS2 recebe o plugue Tipo 2
 * (carga lenta), mas o carro só Tipo 2 não recebe o CCS2. Os outros padrões exigem o mesmo conector.
 */
export function vehicleAccepts(vehicle: ConnectorStandard, connector: ConnectorStandard): boolean {
  return vehicle === connector || (vehicle === 'CCS2' && connector === 'TYPE2');
}

/** Carro de carga rápida plugado num conector de carga lenta: encaixa, mas carrega devagar. */
export const isSlowFallback = (vehicle: ConnectorStandard, connector: ConnectorStandard) =>
  vehicle === 'CCS2' && connector === 'TYPE2';
