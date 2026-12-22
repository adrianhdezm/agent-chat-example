import type { AppContext } from '../app-context.ts';

declare global {
  namespace Express {
    interface Locals {
      context: AppContext;
    }
  }
}
