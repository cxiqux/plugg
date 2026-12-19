/** Motoristas e carros da demonstração. O app de gestão nunca mostra nome nem CPF (RN-M2-05). */

export const VEHICLES = [
  { fipeCode: '015042-0', brand: 'BYD', model: 'Dolphin', year: 2025, batteryKwh: 44.9, dc: true, maxDcW: 60_000, maxAcW: 6_600 },
  { fipeCode: '015057-9', brand: 'BYD', model: 'Dolphin Mini', year: 2025, batteryKwh: 38, dc: true, maxDcW: 40_000, maxAcW: 6_600 },
  { fipeCode: '015061-7', brand: 'BYD', model: 'Seal', year: 2024, batteryKwh: 82.5, dc: true, maxDcW: 150_000, maxAcW: 7_000 },
  { fipeCode: '025336-0', brand: 'Volvo', model: 'EX30', year: 2025, batteryKwh: 69, dc: true, maxDcW: 153_000, maxAcW: 11_000 },
  { fipeCode: '036084-1', brand: 'GWM', model: 'Ora 03', year: 2024, batteryKwh: 63, dc: true, maxDcW: 80_000, maxAcW: 11_000 },
  { fipeCode: '024319-4', brand: 'Peugeot', model: 'e-2008', year: 2024, batteryKwh: 50, dc: true, maxDcW: 100_000, maxAcW: 7_400 },
  { fipeCode: '025327-1', brand: 'Renault', model: 'Kwid E-Tech', year: 2024, batteryKwh: 26.8, dc: false, maxDcW: 0, maxAcW: 6_600 },
  { fipeCode: '015069-2', brand: 'BYD', model: 'Song Plus DM-i', year: 2025, batteryKwh: 18.3, dc: false, maxDcW: 0, maxAcW: 6_600 },
] as const;

const NAMES = [
  'Ana Ribeiro',
  'Bruno Tavares',
  'Carla Mendes',
  'Daniel Fonseca',
  'Eduarda Lima',
  'Felipe Nogueira',
  'Gabriela Duarte',
  'Henrique Moraes',
  'Isabela Cardoso',
  'João Batista',
  'Larissa Pires',
  'Marcelo Antunes',
  'Natália Barros',
  'Otávio Rezende',
  'Patrícia Gomes',
  'Rodrigo Siqueira',
];

/** Motoristas com CPF fictício (só a API guarda; nada disso aparece no app). */
export const DRIVERS = NAMES.map((name, i) => ({
  id: `0190a1b2-0000-7000-8000-${String(100 + i).padStart(12, '0')}`,
  name,
  cpf: String(10_000_000_000 + i * 7_919_191).slice(0, 11),
}));
