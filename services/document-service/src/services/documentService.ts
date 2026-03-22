import {
  PutCommand,
  GetCommand,
  UpdateCommand,
  ScanCommand,
} from '@aws-sdk/lib-dynamodb';
import docClient from '../../../../shared/utils/dynamoClient';
import { publishEvent } from '../../../../shared/events/eventPublisher';
import { PASSPORT_EXPIRING } from '../../../../shared/events/eventTypes';
import logger from '../../../../shared/utils/logger';

interface AppError extends Error {
  statusCode?: number;
}

const TABLE_NAME = process.env.PASSPORTS_TABLE;
const EXPIRY_THRESHOLD_DAYS = 90;

class DocumentService {
  async createPassport(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const now = new Date().toISOString();

    const item = {
      ...data,
      createdAt: now,
      updatedAt: now,
    };

    const params = {
      TableName: TABLE_NAME,
      Item: item,
      ConditionExpression: 'attribute_not_exists(userId)',
    };

    try {
      await docClient.send(new PutCommand(params));
      logger.info('Passport created', { userId: data.userId });
      return item;
    } catch (err) {
      const e = err as AppError;
      if (e.name === 'ConditionalCheckFailedException') {
        const conflictError: AppError = new Error('Passport already exists for this user');
        conflictError.statusCode = 409;
        throw conflictError;
      }
      logger.error('Error creating passport', { error: e.message });
      throw err;
    }
  }

  async getPassport(userId: string): Promise<Record<string, unknown> | null> {
    const params = {
      TableName: TABLE_NAME,
      Key: { userId },
    };

    try {
      const result = await docClient.send(new GetCommand(params));
      if (!result.Item) {
        return null;
      }
      logger.info('Passport retrieved', { userId });
      return result.Item as Record<string, unknown>;
    } catch (err) {
      logger.error('Error retrieving passport', { userId, error: (err as Error).message });
      throw err;
    }
  }

  async updatePassport(userId: string, updates: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
    const allowedFields = [
      'passportNumber',
      'issuingCountry',
      'issueDate',
      'expirationDate',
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
      Key: { userId },
      UpdateExpression: `SET ${updateExpressionParts.join(', ')}`,
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: expressionAttributeValues,
      ConditionExpression: 'attribute_exists(userId)',
      ReturnValues: 'ALL_NEW' as const,
    };

    try {
      const result = await docClient.send(new UpdateCommand(params));
      logger.info('Passport updated', { userId });
      return result.Attributes as Record<string, unknown> | undefined;
    } catch (err) {
      const e = err as AppError;
      if (e.name === 'ConditionalCheckFailedException') {
        const notFoundError: AppError = new Error('Passport not found');
        notFoundError.statusCode = 404;
        throw notFoundError;
      }
      logger.error('Error updating passport', { userId, error: e.message });
      throw err;
    }
  }

  async checkExpiringPassports(): Promise<Record<string, unknown>[]> {
    const now = new Date();
    const thresholdDate = new Date(now.getTime() + EXPIRY_THRESHOLD_DAYS * 24 * 60 * 60 * 1000);
    const thresholdDateStr = thresholdDate.toISOString().split('T')[0];
    const nowDateStr = now.toISOString().split('T')[0];

    const params = {
      TableName: TABLE_NAME,
      FilterExpression:
        'expirationDate <= :thresholdDate AND expirationDate >= :today',
      ExpressionAttributeValues: {
        ':thresholdDate': thresholdDateStr,
        ':today': nowDateStr,
      },
    };

    try {
      const result = await docClient.send(new ScanCommand(params));
      const expiringPassports = (result.Items || []) as Record<string, unknown>[];

      logger.info('Found expiring passports', { count: expiringPassports.length });

      const publishPromises = expiringPassports.map(async (passport) => {
        const expirationDate = new Date(passport.expirationDate as string);
        const daysUntilExpiry = Math.ceil(
          (expirationDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
        );

        await publishEvent(PASSPORT_EXPIRING, {
          userId: passport.userId,
          passportNumber: passport.passportNumber,
          expirationDate: passport.expirationDate,
          daysUntilExpiry,
          issuingCountry: passport.issuingCountry,
        });

        logger.info('Passport expiry event published', {
          userId: passport.userId as string,
          expirationDate: passport.expirationDate as string,
          daysUntilExpiry,
        });
      });

      await Promise.all(publishPromises);

      return expiringPassports;
    } catch (err) {
      logger.error('Error checking expiring passports', { error: (err as Error).message });
      throw err;
    }
  }
}

export default new DocumentService();
