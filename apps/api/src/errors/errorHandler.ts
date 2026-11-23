import { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from './AppError';

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'ValidationError', issues: err.issues });
    return;
  }
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  if (err && err.name === 'CastError') {
    res.status(400).json({ error: 'ValidationError', message: 'Identificador inválido' });
    return;
  }
  if (err && err.name === 'ValidationError') {
    res.status(400).json({ error: 'ValidationError', message: err.message });
    return;
  }
  if (err && err.name === 'MulterError') {
    res.status(400).json({ error: 'ValidationError', message: err.message });
    return;
  }
  // eslint-disable-next-line no-console
  console.error(err);
  res.status(500).json({ error: 'InternalServerError' });
};
