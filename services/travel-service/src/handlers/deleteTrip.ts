import { Request, Response } from 'express';
import tripService from '../services/tripService';
import { success, notFound, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const deleteTrip = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const updatedTrip = await tripService.deleteTrip(id);
    logger.info('Trip cancelled (soft delete) via handler', { id });
    success(res, updatedTrip);
  } catch (err) {
    const e = err as AppError;
    if (e.statusCode === 404) {
      notFound(res, e.message);
      return;
    }
    serverError(res, e);
  }
};

export default deleteTrip;
