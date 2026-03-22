import {
  PutCommand,
  GetCommand,
  UpdateCommand,
  DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import docClient from '../../../../shared/utils/dynamoClient';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const TABLE_NAME = process.env.PROFILES_TABLE;

class ProfileService {
  async createProfile(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const item = {
      ...data,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const params = {
      TableName: TABLE_NAME,
      Item: item,
      ConditionExpression: 'attribute_not_exists(userId)',
    };

    try {
      await docClient.send(new PutCommand(params));
      logger.info('Profile created', { userId: data.userId });
      return item;
    } catch (err) {
      const e = err as AppError;
      if (e.name === 'ConditionalCheckFailedException') {
        const conflictError: AppError = new Error('Profile already exists for this user');
        conflictError.statusCode = 409;
        throw conflictError;
      }
      logger.error('Error creating profile', { error: e.message });
      throw err;
    }
  }

  async getProfile(userId: string): Promise<Record<string, unknown> | null> {
    const params = {
      TableName: TABLE_NAME,
      Key: { userId },
    };

    try {
      const result = await docClient.send(new GetCommand(params));
      if (!result.Item) {
        return null;
      }
      logger.info('Profile retrieved', { userId });
      return result.Item as Record<string, unknown>;
    } catch (err) {
      logger.error('Error retrieving profile', { userId, error: (err as Error).message });
      throw err;
    }
  }

  async updateProfile(userId: string, updates: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
    const allowedFields = ['email', 'name', 'phoneNumber', 'nationality', 'dateOfBirth'];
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
      Key: { userId },
      UpdateExpression: `SET ${updateExpressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: expressionAttributeValues,
      ConditionExpression: 'attribute_exists(userId)',
      ReturnValues: 'ALL_NEW' as const,
    };

    try {
      const result = await docClient.send(new UpdateCommand(params));
      logger.info('Profile updated', { userId });
      return result.Attributes as Record<string, unknown> | undefined;
    } catch (err) {
      const e = err as AppError;
      if (e.name === 'ConditionalCheckFailedException') {
        const notFoundError: AppError = new Error('Profile not found');
        notFoundError.statusCode = 404;
        throw notFoundError;
      }
      logger.error('Error updating profile', { userId, error: e.message });
      throw err;
    }
  }

  async deleteProfile(userId: string): Promise<boolean> {
    const params = {
      TableName: TABLE_NAME,
      Key: { userId },
      ConditionExpression: 'attribute_exists(userId)',
    };

    try {
      await docClient.send(new DeleteCommand(params));
      logger.info('Profile deleted', { userId });
      return true;
    } catch (err) {
      const e = err as AppError;
      if (e.name === 'ConditionalCheckFailedException') {
        const notFoundError: AppError = new Error('Profile not found');
        notFoundError.statusCode = 404;
        throw notFoundError;
      }
      logger.error('Error deleting profile', { userId, error: e.message });
      throw err;
    }
  }
}

export default new ProfileService();
