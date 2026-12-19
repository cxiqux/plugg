/**
 * Versão web de ./secure-store.ts. O expo-secure-store não tem implementação no navegador,
 * então aqui os valores vão para o localStorage, que NÃO é cifrado: qualquer script da página
 * consegue ler. Serve para desenvolvimento e testes no navegador, não para produção web.
 *
 * O localStorage pode estar indisponível (aba anônima, cookies bloqueados): nesse caso as
 * leituras devolvem null e as gravações são ignoradas, como um armazenamento vazio.
 */
const PREFIX = 'securestore:';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export async function getItemAsync(key: string): Promise<string | null> {
  try {
    return storage()?.getItem(PREFIX + key) ?? null;
  } catch {
    return null;
  }
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  try {
    storage()?.setItem(PREFIX + key, value);
  } catch {
    // cota cheia ou armazenamento bloqueado: segue sem persistir
  }
}

export async function deleteItemAsync(key: string): Promise<void> {
  try {
    storage()?.removeItem(PREFIX + key);
  } catch {
    // idem
  }
}
