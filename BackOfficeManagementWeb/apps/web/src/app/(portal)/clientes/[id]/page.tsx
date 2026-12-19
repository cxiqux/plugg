'use client';

import { useParams } from 'next/navigation';
import { ClientSheet } from '@/components/client-sheet';

export default function ClientPage() {
  const { id } = useParams<{ id: string }>();
  return <ClientSheet key={id} id={id} />;
}
