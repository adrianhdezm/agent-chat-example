import type { NextFunction, Request, Response } from 'express';

export async function getHealth(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}
