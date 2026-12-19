'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from './ui';

/** Copia o texto e mostra "Copiado" por um instante (link de convite, código). */
export function CopyButton({ text, label = 'Copiar' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => undefined);
        setDone(true);
        window.setTimeout(() => setDone(false), 1_500);
      }}
    >
      {done ? 'Copiado' : label}
    </Button>
  );
}
