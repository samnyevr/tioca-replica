import { Request, Response } from 'express';
import documentService from '../services/documentService';
import { success, error, notFound, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const updatePassport = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.params;

    if (!req.body || Object.keys(req.body).length === 0) {
      error(res, 'No update fields provided', 400);
      return;
    }

    const updatedPassport = await documentService.updatePassport(userId, req.body);
    logger.info('Passport updated via handler', { userId });
    success(res, updatedPassport);
  } catch (err) {
    const e = err as AppError;
    if (e.statusCode === 404) {
      notFound(res, e.message);
      return;
    }
    serverError(res, e);
  }
};

export default updatePassport;
