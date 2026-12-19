import { Suspense } from 'react';
import { ResetAfterSignIn } from '@/components/reset-after-sign-in';
import { LoginScreen } from './login-screen';

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-paper" />}>
      <ResetAfterSignIn>
        <LoginScreen />
      </ResetAfterSignIn>
    </Suspense>
  );
}
