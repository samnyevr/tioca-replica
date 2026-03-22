import express from 'express';
import authMiddleware from '../../../../shared/middleware/authMiddleware';
import createTrip from '../handlers/createTrip';
import getTrip from '../handlers/getTrip';
import listTrips from '../handlers/listTrips';
import updateTrip from '../handlers/updateTrip';
import deleteTrip from '../handlers/deleteTrip';

const router = express.Router();

router.use(authMiddleware);

router.post('/', createTrip);
router.get('/', listTrips);
router.get('/:id', getTrip);
router.put('/:id', updateTrip);
router.delete('/:id', deleteTrip);

export default router;
