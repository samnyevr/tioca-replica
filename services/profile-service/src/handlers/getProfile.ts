import { Request, Response } from 'express';
import profileService from '../services/profileService';
import { success, notFound, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const getProfile = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.params;

    const profile = await profileService.getProfile(userId);

    if (!profile) {
      notFound(res, `Profile not found for userId: ${userId}`);
      return;
    }

    logger.info('Profile retrieved via handler', { userId });
    success(res, profile);
  } catch (err) {
    serverError(res, err as Error);
  }
};

export default getProfile;
