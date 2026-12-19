import { router } from 'expo-router';

/** O motorista fechou a confirmação sem concluir: quem pediu só desiste, sem mostrar erro. */
export class StepUpCancelled extends Error {
  constructor() {
    super('Confirmação cancelada');
    this.name = 'StepUpCancelled';
  }
}

export const isStepUpCancelled = (e: unknown): e is StepUpCancelled => e instanceof StepUpCancelled;

let pending: { resolve: (token: string) => void; reject: (err: Error) => void } | null = null;

/**
 * Abre /verificar (código por SMS ou e-mail) e resolve com o token de step-up (uso único, 5 min),
 * para o header X-Step-Up-Token. A API gasta o token mesmo se a ação falhar: peça um novo a cada tentativa.
 */
export function requestStepUp(): Promise<string> {
  pending?.reject(new StepUpCancelled());
  return new Promise<string>((resolve, reject) => {
    pending = { resolve, reject };
    router.push('/verificar');
  });
}

/** Chamado por /verificar quando o código confere. */
export function completeStepUp(token: string) {
  pending?.resolve(token);
  pending = null;
}

/** Chamado por /verificar ao sair sem concluir. */
export function cancelStepUp() {
  pending?.reject(new StepUpCancelled());
  pending = null;
}
