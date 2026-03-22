import alertService from '../../services/alertService';
import { TRIP_CREATED } from '../../../../../shared/events/eventTypes';
import logger from '../../../../../shared/utils/logger';

interface TripCreatedDetail {
  userId: string;
  id: string;
  destinationCountry?: string;
  startDate: string;
  endDate: string;
}

interface EventBridgeEvent {
  'detail-type': string;
  detail: TripCreatedDetail;
}

interface LambdaResponse {
  statusCode: number;
  body: string;
}

export const handler = async (event: EventBridgeEvent): Promise<LambdaResponse> => {
  logger.info('tripCreatedConsumer invoked', { detailType: event['detail-type'] });

  try {
    const detail = event.detail;

    if (!detail || !detail.userId) {
      logger.warn('tripCreatedConsumer received event with missing detail or userId', { event: event as unknown as Record<string, unknown> });
      return { statusCode: 400, body: 'Missing event detail' };
    }

    const alert = await alertService.createAlert({
      userId: detail.userId,
      type: 'trip',
      message: `Your trip to ${detail.destinationCountry || 'unknown destination'} has been registered successfully. Travel dates: ${detail.startDate} to ${detail.endDate}.`,
      severity: 'low',
      sourceEventType: TRIP_CREATED,
      relatedEntityId: detail.id,
      read: false,
    });

    logger.info('Trip registration alert created', {
      alertId: alert.id as string,
      userId: detail.userId,
      tripId: detail.id,
    });

    return { statusCode: 200, body: JSON.stringify({ alertId: alert.id }) };
  } catch (err) {
    logger.error('tripCreatedConsumer failed', { error: (err as Error).message, stack: (err as Error).stack });
    throw err;
  }
};
