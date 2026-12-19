import { Suspense, type ReactNode } from 'react';
import { PortalShell, Splash } from '@/components/shell';

/**
 * Área autenticada. Tudo aqui depende do token do operador, que só existe no navegador,
 * então a casca renderiza só no cliente (ver PortalShell) e o servidor manda o Splash.
 */
/** A casca espera a sessão do navegador; a navegação para cá pode bloquear. */
export const instant = false;

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Splash />}>
      <PortalShell>{children}</PortalShell>
    </Suspense>
  );
}
