import express from 'express';
import authMiddleware from '../../../../shared/middleware/authMiddleware';
import getAlerts from '../handlers/getAlerts';
import markRead from '../handlers/markRead';

const router = express.Router();

router.use(authMiddleware);

router.get('/', getAlerts);
router.patch('/:id/read', markRead);

export default router;
