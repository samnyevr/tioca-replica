import { Request, Response } from 'express';
import tripService from '../services/tripService';
import Trip from '../models/Trip';
import { success, error, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const createTrip = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.sub;

    const tripData = {
      ...req.body,
      userId,
    };

    const { error: validationError, value } = Trip.validate(tripData);
    if (validationError) {
      const messages = validationError.details.map((d) => d.message);
      error(res, messages, 400);
      return;
    }

    const trip = await tripService.createTrip(value);
    logger.info('Trip created via handler', { userId, tripId: trip.id });
    success(res, trip, 201);
  } catch (err) {
    serverError(res, err as Error);
  }
};

export default createTrip;
