import { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Envuelve handlers async de Express 4 para reenviar errores rechazados a next(err)
 * evitando promesas sin capturar cuando se consulta PostgreSQL u otras operaciones I/O.
 */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
