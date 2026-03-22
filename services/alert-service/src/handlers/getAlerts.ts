import { Request, Response } from 'express';
import alertService from '../services/alertService';
import { success, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const getAlerts = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.sub;

    const alerts = await alertService.getAlertsByUser(userId);
    logger.info('Alerts retrieved via handler', { userId, count: alerts.length });
    success(res, alerts);
  } catch (err) {
    serverError(res, err as Error);
  }
};

export default getAlerts;
