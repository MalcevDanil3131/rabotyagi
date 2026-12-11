import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const e2eDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(e2eDir, '..');
const apiPort = Number(process.env.Demo__Port || 5195);
const webPort = Number(process.env.E2E_WEB_PORT || 5175);
const external = process.env.E2E_EXTERNAL === '1';
const dotnet = process.env.E2E_DOTNET || 'dotnet';
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

if (!external && !process.env.ConnectionStrings__DemoConnection) {
  throw new Error(
    'E2E требует отдельную демо-базу. Запустите `pnpm e2e` из каталога e2e ' +
    'или задайте ConnectionStrings__DemoConnection и E2E_EXTERNAL=1 для уже запущенного стенда.',
  );
}

export default defineConfig({
  testDir: './tests',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  use: {
    baseURL: `http://127.0.0.1:${webPort}`,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    locale: 'ru-RU',
    timezoneId: 'Asia/Yekaterinburg',
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: external
    ? undefined
    : [
        {
          command: `"${dotnet}" "${path.join(rootDir, 'rabotyagi', 'bin', 'Debug', 'net10.0', 'rabotyagi.dll')}"`,
          cwd: rootDir,
          url: `http://127.0.0.1:${apiPort}/healthz/ready`,
          timeout: 180_000,
          reuseExistingServer: false,
          stdout: 'pipe',
          stderr: 'pipe',
          env: {
            ...process.env,
            ASPNETCORE_ENVIRONMENT: 'Demo',
            DOTNET_ENVIRONMENT: 'Demo',
            Demo__Enabled: 'true',
            Demo__Port: String(apiPort),
            BootstrapAdmin__Enabled: 'false',
            RequestSecurity__AllowedOrigins__0: `http://127.0.0.1:${webPort}`,
            // The suite intentionally performs many logins, registrations and demo switches.
            RequestSecurity__DemoPermitLimit: '200',
            RequestSecurity__RegisterPermitLimit: '50',
            RequestSecurity__LoginPermitLimit: '50',
            RequestSecurity__PasswordPermitLimit: '50',
          },
        },
        {
          command: `"${pnpm}" --dir "${path.join(rootDir, 'frontend')}" dev:demo --port ${webPort} --strictPort`,
          url: `http://127.0.0.1:${webPort}`,
          timeout: 120_000,
          reuseExistingServer: false,
          stdout: 'pipe',
          stderr: 'pipe',
          env: {
            ...process.env,
            API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
          },
        },
      ],
});
