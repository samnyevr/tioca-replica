import { Request, Response } from 'express';
import tripService from '../services/tripService';
import { success, notFound, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const getTrip = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const trip = await tripService.getTrip(id);

    if (!trip) {
      notFound(res, `Trip not found with id: ${id}`);
      return;
    }

    logger.info('Trip retrieved via handler', { id });
    success(res, trip);
  } catch (err) {
    serverError(res, err as Error);
  }
};

export default getTrip;
