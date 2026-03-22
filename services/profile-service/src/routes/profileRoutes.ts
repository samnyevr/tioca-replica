import express from 'express';
import authMiddleware from '../../../../shared/middleware/authMiddleware';
import createProfile from '../handlers/createProfile';
import getProfile from '../handlers/getProfile';
import updateProfile from '../handlers/updateProfile';

const router = express.Router();

router.use(authMiddleware);

router.post('/', createProfile);
router.get('/:userId', getProfile);
router.put('/:userId', updateProfile);

export default router;
