import { router } from 'expo-router';

import { NewVehicleForm } from '@/components/vehicle-form';

export default function NewVehicle() {
  return <NewVehicleForm onDone={() => router.back()} />;
}
