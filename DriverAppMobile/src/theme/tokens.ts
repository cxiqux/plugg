import { Platform } from 'react-native';

/**
 * Marca do operador (TenantBranding · M3). No app do motorista a marca é do operador,
 * então cores, nome e textos vêm da API. Estes valores são o tema de referência
 * ("opção 1") usado enquanto a API não responde.
 */
export type Branding = {
  displayName: string;
  primaryColor: string;
  secondaryColor: string;
  texts: {
    slogan: string;
    welcome: string;
    termsUrl: string;
    privacyUrl: string;
  };
};

export const defaultBranding: Branding = {
  displayName: 'RECARPLUG',
  primaryColor: '#C6F432',
  secondaryColor: '#121212',
  texts: {
    slogan: 'Plugou. Carregou. Seguiu.',
    welcome: 'Recarregue seu elétrico pelo QR do carregador e pague com Pix ou cartão.',
    termsUrl: 'https://plugga.com.br/termos',
    privacyUrl: 'https://plugga.com.br/privacidade',
  },
};

export const palette = {
  ink: '#121212',
  paper: '#F5F5F0',
  surface: '#FFFFFF',
  line: '#E4E4DC',
  slate: '#3D3D3D',
  muted: '#6B6B66',
  faint: '#9A9A93',
  success: '#16794A',
  successBg: '#E3F4EA',
  warning: '#9A5B00',
  warningBg: '#FFF2D6',
  danger: '#B42318',
  dangerBg: '#FDE8E6',
  info: '#1D4ED8',
  infoBg: '#E6EDFD',
  pix: '#32BCAD',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 40 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;

export const fonts = {
  display: 'Sora_700Bold',
  displaySemi: 'Sora_600SemiBold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
} as const;

export const shadow = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(18,18,18,0.06)' },
  default: {
    shadowColor: '#121212',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
});
