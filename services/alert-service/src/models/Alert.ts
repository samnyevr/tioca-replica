import Joi from 'joi';

export interface AlertData {
  id?: string;
  userId: string;
  type: 'trip' | 'passport' | 'assistance' | 'general';
  message: string;
  severity: 'low' | 'medium' | 'high';
  sourceEventType?: string | null;
  relatedEntityId?: string | null;
  read?: boolean;
  createdAt?: string;
}

const alertSchema = Joi.object({
  id: Joi.string().uuid().optional(),
  userId: Joi.string().required(),
  type: Joi.string()
    .valid('trip', 'passport', 'assistance', 'general')
    .required(),
  message: Joi.string().min(1).max(1000).required(),
  severity: Joi.string().valid('low', 'medium', 'high').required(),
  sourceEventType: Joi.string().optional().allow('', null),
  relatedEntityId: Joi.string().optional().allow('', null),
  read: Joi.boolean().default(false),
  createdAt: Joi.string().isoDate().optional(),
});

class Alert {
  id?: string;
  userId: string;
  type: string;
  message: string;
  severity: string;
  sourceEventType: string | null;
  relatedEntityId: string | null;
  read: boolean;
  createdAt: string;

  constructor(data: AlertData) {
    this.id = data.id;
    this.userId = data.userId;
    this.type = data.type;
    this.message = data.message;
    this.severity = data.severity;
    this.sourceEventType = data.sourceEventType || null;
    this.relatedEntityId = data.relatedEntityId || null;
    this.read = data.read !== undefined ? data.read : false;
    this.createdAt = data.createdAt || new Date().toISOString();
  }

  static validate(data: unknown): Joi.ValidationResult {
    return alertSchema.validate(data, { abortEarly: false, stripUnknown: true });
  }
}

export default Alert;
