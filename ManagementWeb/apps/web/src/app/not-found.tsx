import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-4">
      <div className="max-w-sm text-center">
        <p className="font-display text-5xl font-bold text-ink">404</p>
        <p className="mt-2 font-medium">Página não encontrada</p>
        <p className="mt-1 text-sm text-muted">O endereço pode ter mudado ou o registro não existe mais.</p>
        <Link href="/" className="mt-6 inline-flex h-10 items-center rounded-md bg-brand px-4 font-display text-sm font-bold text-brand-ink">
          Voltar para a visão geral
        </Link>
      </div>
    </main>
  );
}
