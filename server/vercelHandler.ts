import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from './app';

const app = createApp({ staticDir: false });

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
