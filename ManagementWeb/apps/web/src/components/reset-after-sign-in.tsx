'use client';

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { sessionStore } from '@/lib/session';

/**
 * O Next guarda a tela escondida com tudo o que foi digitado (Cache Components). No acesso, isso traria de
 * volta o passo do código e a senha quando a pessoa saísse; depois de entrar, a chave nova zera o conteúdo.
 */
export function ResetAfterSignIn({ children }: { children: ReactNode }) {
  const [visit, setVisit] = useState(0);
  useEffect(
    () => () => {
      if (sessionStore.getSnapshot().status === 'authenticated') setVisit((v) => v + 1);
    },
    [],
  );
  return <Fragment key={visit}>{children}</Fragment>;
}
