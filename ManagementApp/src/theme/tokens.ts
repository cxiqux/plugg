import { Platform } from 'react-native';

/**
 * Tema do app de gestão (M2): o "ops" do protótipo do estúdio, escuro, com o lima da marca.
 * Tokens de hC5yUrYnL1qVPoj5-grok-workspace/src/styles.css (opção 1 da plataforma).
 */
export const brand = {
  displayName: 'RECARPLUG Gestão',
  primaryColor: '#C6F432',
} as const;

export const palette = {
  /** Fundo das telas. */
  ink: '#121212',
  /** Cartões e linhas de lista. */
  ink2: '#1A1A1A',
  /** Campos e áreas pressionadas. */
  ink3: '#222220',
  line: '#2C2C2C',
  slate: '#3D3D3D',
  /** Texto principal. */
  paper: '#F5F5F0',
  paper2: '#E7E7E0',
  /** Texto secundário. */
  mist: '#8F8F86',
  faint: '#6B6B64',
  lime: '#C6F432',
  success: '#C6F432',
  successBg: 'rgba(198, 244, 50, 0.12)',
  warning: '#F2B544',
  warningBg: 'rgba(242, 181, 68, 0.14)',
  danger: '#FF7A6B',
  dangerBg: 'rgba(255, 122, 107, 0.14)',
  info: '#8FB3FF',
  infoBg: 'rgba(143, 179, 255, 0.14)',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 40 } as const;
export const radius = { sm: 8, md: 14, lg: 18, xl: 24, pill: 999 } as const;

export const fonts = {
  display: 'Sora_700Bold',
  displaySemi: 'Sora_600SemiBold',
  body: 'Roboto_400Regular',
  bodyMedium: 'Roboto_500Medium',
  bodyBold: 'Roboto_700Bold',
} as const;

export const shadow = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(0,0,0,0.3)' },
  default: {},
});
