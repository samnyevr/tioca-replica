import alertService from '../../services/alertService';
import { PASSPORT_EXPIRING } from '../../../../../shared/events/eventTypes';
import logger from '../../../../../shared/utils/logger';

interface PassportExpiringDetail {
  userId: string;
  passportNumber?: string;
  expirationDate: string;
  daysUntilExpiry?: number;
}

interface EventBridgeEvent {
  'detail-type': string;
  detail: PassportExpiringDetail;
}

interface LambdaResponse {
  statusCode: number;
  body: string;
}

export const handler = async (event: EventBridgeEvent): Promise<LambdaResponse> => {
  logger.info('passportExpiringConsumer invoked', { detailType: event['detail-type'] });

  try {
    const detail = event.detail;

    if (!detail || !detail.userId) {
      logger.warn('passportExpiringConsumer received event with missing detail or userId', { event: event as unknown as Record<string, unknown> });
      return { statusCode: 400, body: 'Missing event detail' };
    }

    const daysUntilExpiry = detail.daysUntilExpiry ?? 'fewer than 90';
    const severity =
      typeof daysUntilExpiry === 'number' && daysUntilExpiry <= 30
        ? 'high'
        : typeof daysUntilExpiry === 'number' && daysUntilExpiry <= 60
        ? 'medium'
        : 'low';

    const alert = await alertService.createAlert({
      userId: detail.userId,
      type: 'passport',
      message: `Your passport (${detail.passportNumber || 'N/A'}) is expiring on ${detail.expirationDate}. Please renew it as soon as possible.`,
      severity,
      sourceEventType: PASSPORT_EXPIRING,
      relatedEntityId: detail.userId,
      read: false,
    });

    logger.info('Passport expiry alert created', {
      alertId: alert.id as string,
      userId: detail.userId,
      expirationDate: detail.expirationDate,
    });

    return { statusCode: 200, body: JSON.stringify({ alertId: alert.id }) };
  } catch (err) {
    logger.error('passportExpiringConsumer failed', { error: (err as Error).message, stack: (err as Error).stack });
    throw err;
  }
};
