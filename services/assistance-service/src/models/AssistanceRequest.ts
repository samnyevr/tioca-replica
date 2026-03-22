import Joi from 'joi';

export interface AssistanceRequestData {
  id?: string;
  userId: string;
  location: string;
  issueType: 'medical' | 'legal' | 'lost_documents' | 'evacuation' | 'other';
  description: string;
  status?: 'open' | 'in_progress' | 'resolved' | 'closed';
  createdAt?: string;
  updatedAt?: string;
}

const assistanceRequestSchema = Joi.object({
  id: Joi.string().uuid().optional(),
  userId: Joi.string().required(),
  location: Joi.string().min(1).max(500).required(),
  issueType: Joi.string()
    .valid('medical', 'legal', 'lost_documents', 'evacuation', 'other')
    .required(),
  description: Joi.string().min(1).max(2000).required(),
  status: Joi.string()
    .valid('open', 'in_progress', 'resolved', 'closed')
    .default('open'),
  createdAt: Joi.string().isoDate().optional(),
  updatedAt: Joi.string().isoDate().optional(),
});

class AssistanceRequest {
  id?: string;
  userId: string;
  location: string;
  issueType: string;
  description: string;
  status: string;
  createdAt: string;
  updatedAt: string;

  constructor(data: AssistanceRequestData) {
    this.id = data.id;
    this.userId = data.userId;
    this.location = data.location;
    this.issueType = data.issueType;
    this.description = data.description;
    this.status = data.status || 'open';
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
  }

  static validate(data: unknown): Joi.ValidationResult {
    return assistanceRequestSchema.validate(data, { abortEarly: false, stripUnknown: true });
  }
}

export default AssistanceRequest;
