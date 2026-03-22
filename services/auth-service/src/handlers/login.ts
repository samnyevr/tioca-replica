import { Request, Response } from 'express';
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { success, error, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const cognitoClient = new CognitoIdentityProviderClient({
  region: process.env.AWS_REGION || 'us-east-1',
});

const login = async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body as { email: string; password: string };

  if (!email || !password) {
    error(res, 'email and password are required', 400);
    return;
  }

  const clientId = process.env.COGNITO_USER_POOL_CLIENT_ID;
  if (!clientId) {
    logger.error('COGNITO_USER_POOL_CLIENT_ID is not set');
    error(res, 'Server configuration error', 500);
    return;
  }

  const params = {
    AuthFlow: 'USER_PASSWORD_AUTH' as const,
    ClientId: clientId,
    AuthParameters: {
      USERNAME: email,
      PASSWORD: password,
    },
  };

  try {
    const command = new InitiateAuthCommand(params);
    const result = await cognitoClient.send(command);

    const { AuthenticationResult } = result;

    if (!AuthenticationResult) {
      logger.warn('Authentication challenge received; not handled', { ChallengeName: result.ChallengeName });
      error(res, 'Authentication challenge required', 400);
      return;
    }

    logger.info('User logged in successfully', { email });

    success(res, {
      message: 'Login successful',
      AccessToken: AuthenticationResult.AccessToken,
      IdToken: AuthenticationResult.IdToken,
      RefreshToken: AuthenticationResult.RefreshToken,
      ExpiresIn: AuthenticationResult.ExpiresIn,
      TokenType: AuthenticationResult.TokenType,
    });
  } catch (err) {
    const e = err as Error & { name: string };
    if (e.name === 'NotAuthorizedException') {
      error(res, 'Invalid email or password', 401);
      return;
    }
    if (e.name === 'UserNotConfirmedException') {
      error(res, 'User account is not confirmed. Please verify your email.', 403);
      return;
    }
    if (e.name === 'UserNotFoundException') {
      error(res, 'Invalid email or password', 401);
      return;
    }
    logger.error('Cognito InitiateAuth error', { error: e.message });
    serverError(res, e);
  }
};

export default login;
