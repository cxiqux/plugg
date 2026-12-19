import { createContext, useContext, type ReactNode } from 'react';

import { defaultBranding, type Branding } from './tokens';

const BrandContext = createContext<Branding>(defaultBranding);

/** Quando a API existir, carregar GET /v1/branding e passar aqui. */
export function BrandProvider({ value, children }: { value?: Branding; children: ReactNode }) {
  return <BrandContext.Provider value={value ?? defaultBranding}>{children}</BrandContext.Provider>;
}

export function useBrand() {
  return useContext(BrandContext);
}
