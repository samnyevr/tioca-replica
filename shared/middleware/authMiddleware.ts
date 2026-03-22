import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { error } from '../utils/response';
import logger from '../utils/logger';

declare global {
  namespace Express {
    interface Request {
      user?: jwt.JwtPayload & { sub: string };
    }
  }
}

const authMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];

  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    logger.warn('Missing or malformed Authorization header');
    error(res, 'Unauthorized: No token provided', 401);
    return;
  }

  const token = authHeader.split(' ')[1];

  if (!token) {
    logger.warn('Token is empty after Bearer prefix');
    error(res, 'Unauthorized: No token provided', 401);
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    logger.error('JWT_SECRET environment variable is not set');
    error(res, 'Server configuration error', 500);
    return;
  }

  try {
    const decoded = jwt.verify(token, secret) as jwt.JwtPayload & { sub: string };
    req.user = decoded;
    next();
  } catch (err) {
    logger.warn('JWT verification failed', { error: (err as Error).message });
    error(res, 'Unauthorized: Invalid or expired token', 401);
  }
};

export default authMiddleware;
