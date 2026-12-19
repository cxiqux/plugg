import { useState } from 'react';
import { View } from 'react-native';

import { Body, Button, Heading, Kicker } from '@/components/ui';
import { NewVehicleForm } from '@/components/vehicle-form';
import { onboardingNext } from '@/lib/navigation';
import { space } from '@/theme/tokens';

/** Onboarding (opcional): veículo pela Tabela FIPE. */
export default function OnboardingVehicle() {
  const [leaving, setLeaving] = useState(false);
  const next = () => {
    setLeaving(true);
    onboardingNext('veiculo').finally(() => setLeaving(false));
  };
  return (
    <NewVehicleForm
      onDone={next}
      intro={
        <View style={{ gap: space.sm }}>
          <Kicker>Etapa opcional</Kicker>
          <Heading>Qual é o seu carro?</Heading>
          <Body>Com o veículo, o mapa mostra só os carregadores compatíveis. Você também pode cadastrar depois, em Conta.</Body>
          <Button label={leaving ? 'Aguarde…' : 'Pular por agora'} variant="ghost" disabled={leaving} onPress={next} />
        </View>
      }
    />
  );
}
