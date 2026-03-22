import { Request, Response } from 'express';
import tripService from '../services/tripService';
import { success, error, notFound, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const updateTrip = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    if (!req.body || Object.keys(req.body).length === 0) {
      error(res, 'No update fields provided', 400);
      return;
    }

    const updatedTrip = await tripService.updateTrip(id, req.body);
    logger.info('Trip updated via handler', { id });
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

export default updateTrip;
