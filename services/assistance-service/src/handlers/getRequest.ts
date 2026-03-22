import { Request, Response } from 'express';
import assistanceService from '../services/assistanceService';
import { success, notFound, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const getRequest = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const request = await assistanceService.getRequest(id);

    if (!request) {
      notFound(res, `Assistance request not found with id: ${id}`);
      return;
    }

    logger.info('Assistance request retrieved via handler', { id });
    success(res, request);
  } catch (err) {
    serverError(res, err as Error);
  }
};

export default getRequest;
