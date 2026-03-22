import express from 'express';
import register from '../handlers/register';
import login from '../handlers/login';
import verify from '../handlers/verify';

const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.post('/verify', verify);

export default router;
