import { Suspense } from 'react';
import { ForgotScreen } from './forgot-screen';

/** Esqueci minha senha: pede o link de redefinição por e-mail. */
export default function ForgotPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-paper" />}>
      <ForgotScreen />
    </Suspense>
  );
}
