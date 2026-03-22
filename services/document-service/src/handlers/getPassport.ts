import { Request, Response } from 'express';
import documentService from '../services/documentService';
import { success, notFound, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const getPassport = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.params;

    const passport = await documentService.getPassport(userId);

    if (!passport) {
      notFound(res, `Passport not found for userId: ${userId}`);
      return;
    }

    logger.info('Passport retrieved via handler', { userId });
    success(res, passport);
  } catch (err) {
    serverError(res, err as Error);
  }
};

export default getPassport;
