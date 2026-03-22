import { Request, Response } from 'express';
import assistanceService from '../services/assistanceService';
import AssistanceRequest from '../models/AssistanceRequest';
import { success, error, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const createRequest = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.sub;

    const requestData = {
      ...req.body,
      userId,
    };

    const { error: validationError, value } = AssistanceRequest.validate(requestData);
    if (validationError) {
      const messages = validationError.details.map((d) => d.message);
      error(res, messages, 400);
      return;
    }

    const request = await assistanceService.createRequest(value);
    logger.info('Assistance request created via handler', { userId, requestId: request.id });
    success(res, request, 201);
  } catch (err) {
    serverError(res, err as Error);
  }
};

export default createRequest;
