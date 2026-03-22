import { Request, Response } from 'express';
import assistanceService from '../services/assistanceService';
import { success, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const listRequests = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.sub;

    const requests = await assistanceService.listRequestsByUser(userId);
    logger.info('Assistance requests listed via handler', { userId, count: requests.length });
    success(res, requests);
  } catch (err) {
    serverError(res, err as Error);
  }
};

export default listRequests;
