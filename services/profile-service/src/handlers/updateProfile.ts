import { Request, Response } from 'express';
import profileService from '../services/profileService';
import { success, error, notFound, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const updateProfile = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.params;

    if (!req.body || Object.keys(req.body).length === 0) {
      error(res, 'No update fields provided', 400);
      return;
    }

    const updatedProfile = await profileService.updateProfile(userId, req.body);
    logger.info('Profile updated via handler', { userId });
    success(res, updatedProfile);
  } catch (err) {
    const e = err as AppError;
    if (e.statusCode === 404) {
      notFound(res, e.message);
      return;
    }
    serverError(res, e);
  }
};

export default updateProfile;
