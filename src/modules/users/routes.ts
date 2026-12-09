import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { getMe } from './controller.js';

export const usersRouter: Router = Router();

usersRouter.get('/me', authenticate, getMe);
