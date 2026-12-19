import { redirect } from 'next/navigation';

/** O portal interno abre no cadastro de clientes, a primeira entrega do M4. */
export default function Home() {
  redirect('/clientes');
}
