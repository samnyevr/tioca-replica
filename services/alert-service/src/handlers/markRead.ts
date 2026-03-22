import { Request, Response } from 'express';
import alertService from '../services/alertService';
import { success, notFound, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const markRead = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const updatedAlert = await alertService.markAsRead(id);
    logger.info('Alert marked as read via handler', { id });
    success(res, updatedAlert);
  } catch (err) {
    const e = err as AppError;
    if (e.statusCode === 404) {
      notFound(res, e.message);
      return;
    }
    serverError(res, e);
  }
};

export default markRead;
