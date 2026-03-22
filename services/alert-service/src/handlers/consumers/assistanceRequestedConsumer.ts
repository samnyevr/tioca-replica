import alertService from '../../services/alertService';
import { ASSISTANCE_REQUESTED } from '../../../../../shared/events/eventTypes';
import logger from '../../../../../shared/utils/logger';

interface AssistanceRequestedDetail {
  userId: string;
  id: string;
  issueType: 'medical' | 'legal' | 'lost_documents' | 'evacuation' | 'other';
  location?: string;
}

interface EventBridgeEvent {
  'detail-type': string;
  detail: AssistanceRequestedDetail;
}

interface LambdaResponse {
  statusCode: number;
  body: string;
}

const issueTypeLabels: Record<string, string> = {
  medical: 'Medical Emergency',
  legal: 'Legal Assistance',
  lost_documents: 'Lost Documents',
  evacuation: 'Evacuation Request',
  other: 'General Assistance',
};

export const handler = async (event: EventBridgeEvent): Promise<LambdaResponse> => {
  logger.info('assistanceRequestedConsumer invoked', { detailType: event['detail-type'] });

  try {
    const detail = event.detail;

    if (!detail || !detail.userId) {
      logger.warn('assistanceRequestedConsumer received event with missing detail or userId', { event: event as unknown as Record<string, unknown> });
      return { statusCode: 400, body: 'Missing event detail' };
    }

    const issueLabel = issueTypeLabels[detail.issueType] || 'Assistance Request';

    const alert = await alertService.createAlert({
      userId: detail.userId,
      type: 'assistance',
      message: `Your ${issueLabel} request has been received and is being processed. Request ID: ${detail.id}. Location: ${detail.location || 'unknown'}.`,
      severity: detail.issueType === 'medical' || detail.issueType === 'evacuation' ? 'high' : 'medium',
      sourceEventType: ASSISTANCE_REQUESTED,
      relatedEntityId: detail.id,
      read: false,
    });

    logger.info('Assistance request alert created', {
      alertId: alert.id as string,
      userId: detail.userId,
      requestId: detail.id,
      issueType: detail.issueType,
    });

    return { statusCode: 200, body: JSON.stringify({ alertId: alert.id }) };
  } catch (err) {
    logger.error('assistanceRequestedConsumer failed', { error: (err as Error).message, stack: (err as Error).stack });
    throw err;
  }
};
