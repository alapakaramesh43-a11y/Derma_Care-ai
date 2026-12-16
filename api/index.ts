import type { Request, Response } from 'express';
import { createApp } from '../server/app';

const app = createApp({ staticDir: false });

export default function handler(req: Request, res: Response): void {
  app(req, res);
}
