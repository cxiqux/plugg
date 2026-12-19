import { useState } from 'react';
import { View } from 'react-native';

import { PlaceEditor } from '@/components/place-form';
import { Body, Button, Heading, Kicker } from '@/components/ui';
import { onboardingNext } from '@/lib/navigation';
import { space } from '@/theme/tokens';

/** Onboarding (opcional): endereço de casa, com detecção de condomínio cliente. */
export default function OnboardingAddress() {
  const [leaving, setLeaving] = useState(false);
  const next = () => {
    setLeaving(true);
    onboardingNext('endereco').finally(() => setLeaving(false));
  };
  return (
    <PlaceEditor
      title="Seu endereço"
      onDone={next}
      intro={
        <View style={{ gap: space.sm }}>
          <Kicker>Etapa opcional</Kicker>
          <Heading>Onde você mora?</Heading>
          <Body>Usamos o endereço para mostrar carregadores perto de você e, se o seu condomínio usa o RecarPlug, liberar os carregadores dele.</Body>
          <Button label={leaving ? 'Aguarde…' : 'Pular por agora'} variant="ghost" disabled={leaving} onPress={next} />
        </View>
      }
    />
  );
}
