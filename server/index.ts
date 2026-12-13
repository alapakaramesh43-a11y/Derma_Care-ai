import { createApp } from './app';

if (process.argv.includes('--prod') && !process.env.NODE_ENV) {
  process.env.NODE_ENV = 'production';
}

const port = Number(process.env.PORT ?? 3001) || 3001;
const app = createApp();

const server = app.listen(port, () => {
  console.info(
    `[skincare-ai-screening] Express API listening on http://localhost:${port} (NODE_ENV=${process.env.NODE_ENV ?? 'development'})`,
  );
});

function shutdown(signal: string): void {
  console.info(`[skincare-ai-screening] Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
