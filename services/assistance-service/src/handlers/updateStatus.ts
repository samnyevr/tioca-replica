import { Request, Response } from 'express';
import assistanceService from '../services/assistanceService';
import { success, error, notFound, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const updateStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { status } = req.body as { status: string };

    if (!status) {
      error(res, 'status field is required', 400);
      return;
    }

    const updatedRequest = await assistanceService.updateRequestStatus(id, status);
    logger.info('Assistance request status updated via handler', { id, status });
    success(res, updatedRequest);
  } catch (err) {
    const e = err as AppError;
    if (e.statusCode === 404) {
      notFound(res, e.message);
      return;
    }
    if (e.statusCode === 400) {
      error(res, e.message, 400);
      return;
    }
    serverError(res, e);
  }
};

export default updateStatus;
