import { v4 as uuidv4 } from 'uuid';
import {
  PutCommand,
  UpdateCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import docClient from '../../../../shared/utils/dynamoClient';
import { publishEvent } from '../../../../shared/events/eventPublisher';
import { ALERT_GENERATED } from '../../../../shared/events/eventTypes';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const TABLE_NAME = process.env.ALERTS_TABLE;

class AlertService {
  async createAlert(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const alertId = (data.id as string) || uuidv4();
    const now = new Date().toISOString();

    const item: Record<string, unknown> = {
      ...data,
      id: alertId,
      read: data.read !== undefined ? data.read : false,
      createdAt: now,
    };

    const params = {
      TableName: TABLE_NAME,
      Item: item,
    };

    try {
      await docClient.send(new PutCommand(params));
      logger.info('Alert created', { alertId, userId: data.userId, type: data.type });

      await publishEvent(ALERT_GENERATED, item);

      return item;
    } catch (err) {
      logger.error('Error creating alert', { error: (err as Error).message });
      throw err;
    }
  }

  async getAlertsByUser(userId: string): Promise<Record<string, unknown>[]> {
    const params = {
      TableName: TABLE_NAME,
      IndexName: 'userId-index',
      KeyConditionExpression: 'userId = :userId',
      ExpressionAttributeValues: {
        ':userId': userId,
      },
      ScanIndexForward: false,
    };

    try {
      const result = await docClient.send(new QueryCommand(params));
      logger.info('Alerts retrieved for user', { userId, count: result.Items?.length });
      return (result.Items || []) as Record<string, unknown>[];
    } catch (err) {
      logger.error('Error retrieving alerts for user', { userId, error: (err as Error).message });
      throw err;
    }
  }

  async markAsRead(id: string): Promise<Record<string, unknown> | undefined> {
    const params = {
      TableName: TABLE_NAME,
      Key: { id },
      UpdateExpression: 'SET #read = :read',
      ExpressionAttributeNames: { '#read': 'read' },
      ExpressionAttributeValues: { ':read': true },
      ConditionExpression: 'attribute_exists(id)',
      ReturnValues: 'ALL_NEW' as const,
    };

    try {
      const result = await docClient.send(new UpdateCommand(params));
      logger.info('Alert marked as read', { id });
      return result.Attributes as Record<string, unknown> | undefined;
    } catch (err) {
      const e = err as AppError;
      if (e.name === 'ConditionalCheckFailedException') {
        const notFoundError: AppError = new Error('Alert not found');
        notFoundError.statusCode = 404;
        throw notFoundError;
      }
      logger.error('Error marking alert as read', { id, error: e.message });
      throw err;
    }
  }
}

export default new AlertService();
