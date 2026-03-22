import express, { Request, Response, NextFunction } from 'express';
import profileRoutes from './routes/profileRoutes';
import logger from '../../../shared/utils/logger';

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/profiles', profileRoutes);

app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', service: 'profile-service' });
});

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Route not found' });
});

// Global error handler
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  logger.error('Unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({ success: false, error: 'Internal server error' });
});

export default app;

if (require.main === module) {
  const PORT = process.env.PORT || 3002;
  app.listen(PORT, () => {
    logger.info(`profile-service listening on port ${PORT}`);
  });
}
