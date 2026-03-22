import documentService from '../services/documentService';
import logger from '../../../../shared/utils/logger';

interface ScheduledEvent {
  time?: string;
  [key: string]: unknown;
}

interface LambdaResponse {
  statusCode: number;
  body: string;
}

export const handler = async (event: ScheduledEvent): Promise<LambdaResponse> => {
  logger.info('checkExpiry scheduled handler invoked', {
    time: event.time || new Date().toISOString(),
  });

  try {
    const expiringPassports = await documentService.checkExpiringPassports();

    logger.info('checkExpiry completed', { processedCount: expiringPassports.length });

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: 'Expiry check completed',
        passportsProcessed: expiringPassports.length,
      }),
    };
  } catch (err) {
    logger.error('checkExpiry handler failed', { error: (err as Error).message, stack: (err as Error).stack });
    throw err;
  }
};
