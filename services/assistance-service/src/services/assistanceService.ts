import { v4 as uuidv4 } from 'uuid';
import {
  PutCommand,
  GetCommand,
  UpdateCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import docClient from '../../../../shared/utils/dynamoClient';
import { publishEvent } from '../../../../shared/events/eventPublisher';
import { ASSISTANCE_REQUESTED } from '../../../../shared/events/eventTypes';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const TABLE_NAME = process.env.ASSISTANCE_TABLE;

class AssistanceService {
  async createRequest(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const requestId = (data.id as string) || uuidv4();
    const now = new Date().toISOString();

    const item: Record<string, unknown> = {
      ...data,
      id: requestId,
      status: data.status || 'open',
      createdAt: now,
      updatedAt: now,
    };

    const params = {
      TableName: TABLE_NAME,
      Item: item,
    };

    try {
      await docClient.send(new PutCommand(params));
      logger.info('Assistance request created', { requestId, userId: data.userId });

      await publishEvent(ASSISTANCE_REQUESTED, item);

      return item;
    } catch (err) {
      logger.error('Error creating assistance request', { error: (err as Error).message });
      throw err;
    }
  }

  async getRequest(id: string): Promise<Record<string, unknown> | null> {
    const params = {
      TableName: TABLE_NAME,
      Key: { id },
    };

    try {
      const result = await docClient.send(new GetCommand(params));
      if (!result.Item) {
        return null;
      }
      logger.info('Assistance request retrieved', { id });
      return result.Item as Record<string, unknown>;
    } catch (err) {
      logger.error('Error retrieving assistance request', { id, error: (err as Error).message });
      throw err;
    }
  }

  async listRequestsByUser(userId: string): Promise<Record<string, unknown>[]> {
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
      logger.info('Assistance requests listed for user', { userId, count: result.Items?.length });
      return (result.Items || []) as Record<string, unknown>[];
    } catch (err) {
      logger.error('Error listing assistance requests for user', { userId, error: (err as Error).message });
      throw err;
    }
  }

  async updateRequestStatus(id: string, status: string): Promise<Record<string, unknown> | undefined> {
    const validStatuses = ['open', 'in_progress', 'resolved', 'closed'];
    if (!validStatuses.includes(status)) {
      const validationError: AppError = new Error(`Invalid status. Must be one of: ${validStatuses.join(', ')}`);
      validationError.statusCode = 400;
      throw validationError;
    }

    const params = {
      TableName: TABLE_NAME,
      Key: { id },
      UpdateExpression: 'SET #status = :status, updatedAt = :updatedAt',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: {
        ':status': status,
        ':updatedAt': new Date().toISOString(),
      },
      ConditionExpression: 'attribute_exists(id)',
      ReturnValues: 'ALL_NEW' as const,
    };

    try {
      const result = await docClient.send(new UpdateCommand(params));
      logger.info('Assistance request status updated', { id, status });
      return result.Attributes as Record<string, unknown> | undefined;
    } catch (err) {
      const e = err as AppError;
      if (e.name === 'ConditionalCheckFailedException') {
        const notFoundError: AppError = new Error('Assistance request not found');
        notFoundError.statusCode = 404;
        throw notFoundError;
      }
      logger.error('Error updating assistance request status', { id, error: e.message });
      throw err;
    }
  }
}

export default new AssistanceService();
