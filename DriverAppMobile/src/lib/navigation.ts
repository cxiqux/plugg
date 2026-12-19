import * as Location from 'expo-location';
import { router } from 'expo-router';

import { api } from '@/lib/api/client';
import type { Page, Place, Vehicle } from '@/lib/api/types';
import * as SecureStore from '@/lib/secure-store';

/** Onboarding de endereço e veículo já concluído ou pulado neste aparelho. */
const ONBOARDING_KEY = 'plugga.onboarding_done';

export type OnboardingStep = 'endereco' | 'veiculo';

async function hasAny(path: string): Promise<boolean | null> {
  try {
    return (await api<Page<Place | Vehicle>>(path, { auth: true })).data.length > 0;
  } catch {
    return null; // sem resposta: não prende o motorista no onboarding
  }
}

/** Próxima etapa opcional que falta (endereço, depois veículo), ou null. */
async function pendingStep(after?: OnboardingStep): Promise<OnboardingStep | null> {
  if (!after) {
    if ((await SecureStore.getItemAsync(ONBOARDING_KEY).catch(() => null)) === '1') return null;
    if ((await hasAny('/v1/drivers/me/places')) === false) return 'endereco';
  }
  if (after !== 'veiculo' && (await hasAny('/v1/drivers/me/vehicles')) === false) return 'veiculo';
  return null;
}

/** Depois do onboarding: a explicação da localização só aparece enquanto a permissão ainda não foi decidida. */
async function toHome(): Promise<void> {
  const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
  const undecided = permission && !permission.granted && permission.canAskAgain;
  router.replace(undecided ? '/permissao-localizacao' : '/mapa');
}

/**
 * Para onde ir depois de entrar (login, cadastro ou código de aparelho novo):
 * se faltar endereço ou veículo, as etapas opcionais do onboarding (com "Pular").
 */
export async function afterSignIn(): Promise<void> {
  const step = await pendingStep();
  if (step) router.replace(`/onboarding/${step}`);
  else await toHome();
}

/** Fim de uma etapa do onboarding (salva ou pulada): segue para a próxima ou para o app. */
export async function onboardingNext(from: OnboardingStep): Promise<void> {
  const step = await pendingStep(from);
  if (step) {
    router.replace(`/onboarding/${step}`);
    return;
  }
  await SecureStore.setItemAsync(ONBOARDING_KEY, '1').catch(() => undefined);
  await toHome();
}
