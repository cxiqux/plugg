import { defineConfig, devices } from '@playwright/test';

/**
 * E2E contra a ManagementAPI real (ainda sem testes: os da etapa de backend simulado saíram).
 * Com PLAYWRIGHT_BASE_URL aponta para um servidor já rodando; sem ele, sobe `next start` na 3200,
 * a origem que o CORS da API aceita (rode `npm run build` antes).
 */
const external = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = external ?? 'http://localhost:3200';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: external
    ? undefined
    : { command: 'npx next start --port 3200', url: `${baseURL}/login`, reuseExistingServer: true, timeout: 120_000 },
});
