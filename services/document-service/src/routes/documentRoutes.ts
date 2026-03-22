import express from 'express';
import authMiddleware from '../../../../shared/middleware/authMiddleware';
import createPassport from '../handlers/createPassport';
import getPassport from '../handlers/getPassport';
import updatePassport from '../handlers/updatePassport';

const router = express.Router();

router.use(authMiddleware);

router.post('/', createPassport);
router.get('/:userId', getPassport);
router.put('/:userId', updatePassport);

export default router;
