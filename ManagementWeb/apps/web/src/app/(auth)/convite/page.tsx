import { Suspense } from 'react';
import { ResetAfterSignIn } from '@/components/reset-after-sign-in';
import { InviteScreen } from './invite-screen';

/** Aceite de convite: o link vem de quem convidou (Configuração › Usuários). */
export default function InvitePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-paper" />}>
      <ResetAfterSignIn>
        <InviteScreen />
      </ResetAfterSignIn>
    </Suspense>
  );
}
