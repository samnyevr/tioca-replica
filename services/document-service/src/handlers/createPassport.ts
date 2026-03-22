import { Request, Response } from 'express';
import documentService from '../services/documentService';
import Passport from '../models/Passport';
import { success, error, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const createPassport = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.sub;

    const passportData = {
      ...req.body,
      userId,
    };

    const { error: validationError, value } = Passport.validate(passportData);
    if (validationError) {
      const messages = validationError.details.map((d) => d.message);
      error(res, messages, 400);
      return;
    }

    const passport = await documentService.createPassport(value);
    logger.info('Passport created via handler', { userId });
    success(res, passport, 201);
  } catch (err) {
    const e = err as AppError;
    if (e.statusCode === 409) {
      error(res, e.message, 409);
      return;
    }
    serverError(res, e);
  }
};

export default createPassport;
