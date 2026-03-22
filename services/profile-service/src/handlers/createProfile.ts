import { Request, Response } from 'express';
import profileService from '../services/profileService';
import Profile from '../models/Profile';
import { success, error, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const createProfile = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.sub;

    const profileData = {
      ...req.body,
      userId,
    };

    const { error: validationError, value } = Profile.validate(profileData);
    if (validationError) {
      const messages = validationError.details.map((d) => d.message);
      error(res, messages, 400);
      return;
    }

    const profile = await profileService.createProfile(value);
    logger.info('Profile created via handler', { userId });
    success(res, profile, 201);
  } catch (err) {
    const e = err as AppError;
    if (e.statusCode === 409) {
      error(res, e.message, 409);
      return;
    }
    serverError(res, e);
  }
};

export default createProfile;
