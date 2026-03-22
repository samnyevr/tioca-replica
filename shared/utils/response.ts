import { Response } from 'express';
import logger from './logger';

export const success = (res: Response, data: unknown, statusCode = 200): Response => {
  return res.status(statusCode).json({
    success: true,
    data,
  });
};

export const error = (res: Response, message: unknown, statusCode = 400): Response => {
  return res.status(statusCode).json({
    success: false,
    error: message,
  });
};

export const notFound = (res: Response, message = 'Resource not found'): Response => {
  return res.status(404).json({
    success: false,
    error: message,
  });
};

export const serverError = (res: Response, err: Error): Response => {
  logger.error('Internal server error', { error: err.message, stack: err.stack });
  return res.status(500).json({
    success: false,
    error: 'Internal server error',
  });
};
