import { Request, Response } from 'express';
import {
  CognitoIdentityProviderClient,
  ConfirmSignUpCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { success, error, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const cognitoClient = new CognitoIdentityProviderClient({
  region: process.env.AWS_REGION || 'us-east-1',
});

const verify = async (req: Request, res: Response): Promise<void> => {
  const { email, code } = req.body as { email: string; code: string };

  if (!email || !code) {
    error(res, 'email and code are required', 400);
    return;
  }

  const clientId = process.env.COGNITO_USER_POOL_CLIENT_ID;
  if (!clientId) {
    logger.error('COGNITO_USER_POOL_CLIENT_ID is not set');
    error(res, 'Server configuration error', 500);
    return;
  }

  const params = {
    ClientId: clientId,
    Username: email,
    ConfirmationCode: code,
  };

  try {
    const command = new ConfirmSignUpCommand(params);
    await cognitoClient.send(command);

    logger.info('User verified successfully', { email });

    success(res, {
      message: 'Email verified successfully. You can now log in.',
    });
  } catch (err) {
    const e = err as Error & { name: string };
    if (e.name === 'CodeMismatchException') {
      error(res, 'Invalid verification code', 400);
      return;
    }
    if (e.name === 'ExpiredCodeException') {
      error(res, 'Verification code has expired. Please request a new one.', 400);
      return;
    }
    if (e.name === 'UserNotFoundException') {
      error(res, 'User not found', 404);
      return;
    }
    if (e.name === 'NotAuthorizedException') {
      error(res, 'User is already confirmed', 400);
      return;
    }
    logger.error('Cognito ConfirmSignUp error', { error: e.message });
    serverError(res, e);
  }
};

export default verify;
