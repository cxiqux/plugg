import { Redirect } from 'expo-router';

import { useSession } from '@/auth/session';

/** Sem sessão salva, abre as boas-vindas. Com sessão, vai direto para o mapa. */
export default function Index() {
  const { status } = useSession();
  if (status === 'loading') return null;
  return <Redirect href={status === 'signedIn' ? '/mapa' : '/boas-vindas'} />;
}
