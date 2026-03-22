import { Request, Response, NextFunction, RequestHandler } from 'express';
import Joi from 'joi';
import { error } from '../utils/response';
import logger from '../utils/logger';

const validateInput = (schema: Joi.Schema): RequestHandler => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const { error: validationError, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    });

    if (validationError) {
      const messages = validationError.details.map((d) => d.message);
      logger.warn('Input validation failed', { errors: messages });
      error(res, messages, 400);
      return;
    }

    req.body = value;
    next();
  };
};

export default validateInput;
