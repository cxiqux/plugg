'use client';

import { Button, Card } from '@/components/ui';

/** Erro inesperado numa tela do portal: mostra a mensagem e deixa tentar de novo sem sair da casca. */
export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="mx-auto mt-10 max-w-lg p-6 text-center">
      <p className="font-display text-lg font-semibold">Algo deu errado nesta tela</p>
      <p className="mt-2 text-sm text-muted">{error.message || 'Erro inesperado.'}</p>
      {error.digest && <p className="mt-1 font-mono text-xs text-faint">{error.digest}</p>}
      <Button variant="dark" className="mt-5" onClick={reset}>
        Tentar de novo
      </Button>
    </Card>
  );
}
