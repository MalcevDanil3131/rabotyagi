import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;
const e2eDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(e2eDir, '..');
const require = createRequire(import.meta.url);
const playwrightCli = require.resolve('@playwright/test/cli');

const apiPort = Number(process.env.Demo__Port || 5195);
const webPort = Number(process.env.E2E_WEB_PORT || 5175);
const external = process.env.E2E_EXTERNAL === '1';
const dotnet = process.env.E2E_DOTNET || 'dotnet';
const adminUrl = new URL(
  process.env.E2E_PG_CONNECTION || 'postgres://postgres:postgres@127.0.0.1:5432/postgres',
);
const dbName = `rabotyagi_demo_e2e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

function demoConnectionString() {
  const host = adminUrl.hostname;
  const port = adminUrl.port || '5432';
  const user = decodeURIComponent(adminUrl.username || 'postgres');
  const password = decodeURIComponent(adminUrl.password || '');
  // Npgsql uses key=value pairs; the generated database name and CI credentials are simple.
  return `Host=${host};Port=${port};Database=${dbName};Username=${user};Password=${password}`;
}

async function adminClient() {
  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  return client;
}

async function createDatabase() {
  const client = await adminClient();
  try {
    await client.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await client.end();
  }
}

async function dropDatabase() {
  const client = await adminClient();
  try {
    await client.query(
      'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
      [dbName],
    );
    await client.query(`DROP DATABASE IF EXISTS "${dbName}"`);
  } finally {
    await client.end();
  }
}

async function removeDemoFiles() {
  await rm(path.join(rootDir, '.demo', dbName), { recursive: true, force: true });
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

async function buildBackend() {
  if (process.env.E2E_SKIP_BUILD === '1') return 0;
  console.log('Собираем API для E2E…');
  return run(dotnet, [
    'build',
    path.join(rootDir, 'rabotyagi', 'rabotyagi.csproj'),
    '--nologo',
    '-clp:ErrorsOnly',
  ]);
}

function printStartup() {
  console.log(`E2E: временная база ${dbName}`);
  console.log(`E2E: API http://127.0.0.1:${apiPort}, интерфейс http://127.0.0.1:${webPort}`);
}

async function main() {
  if (external) {
    if (!process.env.ConnectionStrings__DemoConnection) {
      throw new Error('Для E2E_EXTERNAL=1 задайте ConnectionStrings__DemoConnection запущенного стенда.');
    }
    printStartup();
    return run(process.execPath, [playwrightCli, 'test', ...process.argv.slice(2)], {
      cwd: e2eDir,
      env: process.env,
    });
  }

  const buildCode = await buildBackend();
  if (buildCode !== 0) throw new Error(`Сборка API завершилась с кодом ${buildCode}.`);

  await createDatabase();
  printStartup();

  Object.assign(process.env, {
    ASPNETCORE_ENVIRONMENT: 'Demo',
    DOTNET_ENVIRONMENT: 'Demo',
    Demo__Enabled: 'true',
    Demo__Port: String(apiPort),
    BootstrapAdmin__Enabled: 'false',
    ConnectionStrings__DemoConnection: demoConnectionString(),
    RequestSecurity__AllowedOrigins__0: `http://127.0.0.1:${webPort}`,
    // The suite intentionally performs many logins, registrations and demo switches.
    RequestSecurity__DemoPermitLimit: '200',
    RequestSecurity__RegisterPermitLimit: '50',
    RequestSecurity__LoginPermitLimit: '50',
    RequestSecurity__PasswordPermitLimit: '50',
    API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
    E2E_EXTERNAL: '0',
  });
  if (process.env.E2E_DOTNET) process.env.E2E_DOTNET = dotnet;

  return run(process.execPath, [playwrightCli, 'test', ...process.argv.slice(2)], {
    cwd: e2eDir,
    env: process.env,
  });
}

let exitCode = 1;
try {
  exitCode = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  if (!external) {
    try {
      await dropDatabase();
      console.log(`E2E: временная база ${dbName} удалена`);
    } catch (error) {
      console.error(`E2E: не удалось удалить временную базу ${dbName}: ${error instanceof Error ? error.message : error}`);
    }
    try {
      await removeDemoFiles();
    } catch (error) {
      console.error(`E2E: не удалось удалить файлы ${dbName}: ${error instanceof Error ? error.message : error}`);
    }
  }
}
process.exit(exitCode);
