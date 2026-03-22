import express from 'express';
import authMiddleware from '../../../../shared/middleware/authMiddleware';
import createRequest from '../handlers/createRequest';
import getRequest from '../handlers/getRequest';
import listRequests from '../handlers/listRequests';
import updateStatus from '../handlers/updateStatus';

const router = express.Router();

router.use(authMiddleware);

router.post('/', createRequest);
router.get('/', listRequests);
router.get('/:id', getRequest);
router.patch('/:id/status', updateStatus);

export default router;
