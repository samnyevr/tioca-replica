import { Request, Response } from 'express';
import {
  CognitoIdentityProviderClient,
  SignUpCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { success, error, serverError } from '../../../../shared/utils/response';
import logger from '../../../../shared/utils/logger';

const cognitoClient = new CognitoIdentityProviderClient({
  region: process.env.AWS_REGION || 'us-east-1',
});

const register = async (req: Request, res: Response): Promise<void> => {
  const { email, password, name } = req.body as { email: string; password: string; name: string };

  if (!email || !password || !name) {
    error(res, 'email, password, and name are required', 400);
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
    Password: password,
    UserAttributes: [
      { Name: 'email', Value: email },
      { Name: 'name', Value: name },
    ],
  };

  try {
    const command = new SignUpCommand(params);
    const result = await cognitoClient.send(command);

    logger.info('User registered successfully', { email, userSub: result.UserSub });

    success(
      res,
      {
        message: 'Registration successful. Please verify your email.',
        userSub: result.UserSub,
        userConfirmed: result.UserConfirmed,
      },
      201
    );
  } catch (err) {
    const e = err as Error & { name: string };
    if (e.name === 'UsernameExistsException') {
      error(res, 'An account with this email already exists', 409);
      return;
    }
    if (e.name === 'InvalidPasswordException') {
      error(res, 'Password does not meet requirements', 400);
      return;
    }
    logger.error('Cognito SignUp error', { error: e.message });
    serverError(res, e);
  }
};

export default register;
