import { Suspense } from 'react';
import { ResetScreen } from './reset-screen';

/** Redefinição de senha: o link chega por e-mail (Esqueci minha senha). */
export default function ResetPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-paper" />}>
      <ResetScreen />
    </Suspense>
  );
}
