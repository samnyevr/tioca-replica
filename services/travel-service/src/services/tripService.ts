import { v4 as uuidv4 } from 'uuid';
import {
  PutCommand,
  GetCommand,
  UpdateCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import docClient from '../../../../shared/utils/dynamoClient';
import { publishEvent } from '../../../../shared/events/eventPublisher';
import { TRIP_CREATED } from '../../../../shared/events/eventTypes';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const TABLE_NAME = process.env.TRIPS_TABLE;

class TripService {
  async createTrip(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const tripId = (data.id as string) || uuidv4();
    const now = new Date().toISOString();

    const item: Record<string, unknown> = {
      ...data,
      id: tripId,
      createdAt: now,
      updatedAt: now,
    };

    const params = {
      TableName: TABLE_NAME,
      Item: item,
    };

    try {
      await docClient.send(new PutCommand(params));
      logger.info('Trip created', { tripId, userId: data.userId });

      await publishEvent(TRIP_CREATED, item);

      return item;
    } catch (err) {
      logger.error('Error creating trip', { error: (err as Error).message });
      throw err;
    }
  }

  async getTrip(id: string): Promise<Record<string, unknown> | null> {
    const params = {
      TableName: TABLE_NAME,
      Key: { id },
    };

    try {
      const result = await docClient.send(new GetCommand(params));
      if (!result.Item) {
        return null;
      }
      logger.info('Trip retrieved', { id });
      return result.Item as Record<string, unknown>;
    } catch (err) {
      logger.error('Error retrieving trip', { id, error: (err as Error).message });
      throw err;
    }
  }

  async listTripsByUser(userId: string): Promise<Record<string, unknown>[]> {
    const params = {
      TableName: TABLE_NAME,
      IndexName: 'userId-index',
      KeyConditionExpression: 'userId = :userId',
      ExpressionAttributeValues: {
        ':userId': userId,
      },
    };

    try {
      const result = await docClient.send(new QueryCommand(params));
      logger.info('Trips listed for user', { userId, count: result.Items?.length });
      return (result.Items || []) as Record<string, unknown>[];
    } catch (err) {
      logger.error('Error listing trips for user', { userId, error: (err as Error).message });
      throw err;
    }
  }

  async updateTrip(id: string, updates: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
    const allowedFields = [
      'destinationCountry',
      'startDate',
      'endDate',
      'purpose',
      'status',
    ];

    const filteredUpdates: Record<string, unknown> = Object.keys(updates)
      .filter((key) => allowedFields.includes(key))
      .reduce((obj, key) => {
        obj[key] = updates[key];
        return obj;
      }, {} as Record<string, unknown>);

    filteredUpdates.updatedAt = new Date().toISOString();

    const updateExpressionParts: string[] = [];
    const expressionAttributeNames: Record<string, string> = {};
    const expressionAttributeValues: Record<string, unknown> = {};

    Object.keys(filteredUpdates).forEach((key, index) => {
      const attrName = `#attr${index}`;
      const attrValue = `:val${index}`;
      updateExpressionParts.push(`${attrName} = ${attrValue}`);
      expressionAttributeNames[attrName] = key;
      expressionAttributeValues[attrValue] = filteredUpdates[key];
    });

    const params = {
      TableName: TABLE_NAME,
      Key: { id },
      UpdateExpression: `SET ${updateExpressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: expressionAttributeValues,
      ConditionExpression: 'attribute_exists(id)',
      ReturnValues: 'ALL_NEW' as const,
    };

    try {
      const result = await docClient.send(new UpdateCommand(params));
      logger.info('Trip updated', { id });
      return result.Attributes as Record<string, unknown> | undefined;
    } catch (err) {
      const e = err as AppError;
      if (e.name === 'ConditionalCheckFailedException') {
        const notFoundError: AppError = new Error('Trip not found');
        notFoundError.statusCode = 404;
        throw notFoundError;
      }
      logger.error('Error updating trip', { id, error: e.message });
      throw err;
    }
  }

  async deleteTrip(id: string): Promise<Record<string, unknown> | undefined> {
    return this.updateTrip(id, { status: 'cancelled' });
  }
}

export default new TripService();
