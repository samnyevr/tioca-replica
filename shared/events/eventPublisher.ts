import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import logger from '../utils/logger';

const region = process.env.AWS_REGION || 'us-east-1';
const eventBridgeClient = new EventBridgeClient({ region });

export const publishEvent = async (eventType: string, detail: unknown): Promise<unknown> => {
  const eventBusName = process.env.EVENT_BUS_NAME;

  if (!eventBusName) {
    logger.warn('EVENT_BUS_NAME is not set; skipping event publication', { eventType });
    return;
  }

  const params = {
    Entries: [
      {
        EventBusName: eventBusName,
        Source: 'tioca.platform',
        DetailType: eventType,
        Detail: JSON.stringify(detail),
        Time: new Date(),
      },
    ],
  };

  try {
    const command = new PutEventsCommand(params);
    const result = await eventBridgeClient.send(command);
    logger.info('Event published successfully', { eventType, result: result as unknown as Record<string, unknown> });
    return result;
  } catch (err) {
    logger.error('Failed to publish event', { eventType, error: (err as Error).message });
    throw err;
  }
};
