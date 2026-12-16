import { spawnSync } from 'node:child_process';

const commands = ['npm run build:api', 'npm run build:client'];

for (const command of commands) {
  const result = spawnSync(command, {
    stdio: 'inherit',
    shell: true,
    env: process.env,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
