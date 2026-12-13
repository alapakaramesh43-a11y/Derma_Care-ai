import { createApp } from './app';

if (process.argv.includes('--prod') && !process.env.NODE_ENV) {
  process.env.NODE_ENV = 'production';
}

function resolvePort(rawPort: string | undefined): number {
  if (rawPort === undefined || rawPort.trim() === '') {
    return 3001;
  }
  const parsed = Number(rawPort);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT "${rawPort}": must be an integer between 1 and 65535.`);
  }
  return parsed;
}

const port = resolvePort(process.env.PORT);
const app = createApp();

const server = app.listen(port, () => {
  console.info(
    `[skincare-ai-screening] Express API listening on http://localhost:${port} (NODE_ENV=${process.env.NODE_ENV ?? 'development'})`,
  );
});

function shutdown(signal: string): void {
  console.info(`[skincare-ai-screening] Received ${signal}, shutting down gracefully...`);
  server.closeIdleConnections?.();
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => {
    process.exit(0);
  }, 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
