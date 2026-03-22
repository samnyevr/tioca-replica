import { Request, Response } from 'express';
import tripService from '../services/tripService';
import { success, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const listTrips = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.sub;

    const trips = await tripService.listTripsByUser(userId);
    logger.info('Trips listed via handler', { userId, count: trips.length });
    success(res, trips);
  } catch (err) {
    serverError(res, err as Error);
  }
};

export default listTrips;
