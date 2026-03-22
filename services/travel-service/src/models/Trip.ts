import Joi from 'joi';

export interface TripData {
  id?: string;
  userId: string;
  destinationCountry: string;
  startDate: string;
  endDate: string;
  purpose?: string | null;
  status?: 'planned' | 'active' | 'completed' | 'cancelled';
  createdAt?: string;
  updatedAt?: string;
}

const tripSchema = Joi.object({
  id: Joi.string().uuid().optional(),
  userId: Joi.string().required(),
  destinationCountry: Joi.string().min(1).max(100).required(),
  startDate: Joi.string().isoDate().required(),
  endDate: Joi.string().isoDate().required(),
  purpose: Joi.string().max(500).optional().allow(''),
  status: Joi.string()
    .valid('planned', 'active', 'completed', 'cancelled')
    .default('planned'),
  createdAt: Joi.string().isoDate().optional(),
  updatedAt: Joi.string().isoDate().optional(),
});

class Trip {
  id?: string;
  userId: string;
  destinationCountry: string;
  startDate: string;
  endDate: string;
  purpose: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;

  constructor(data: TripData) {
    this.id = data.id;
    this.userId = data.userId;
    this.destinationCountry = data.destinationCountry;
    this.startDate = data.startDate;
    this.endDate = data.endDate;
    this.purpose = data.purpose || null;
    this.status = data.status || 'planned';
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
  }

  static validate(data: unknown): Joi.ValidationResult {
    return tripSchema.validate(data, { abortEarly: false, stripUnknown: true });
  }
}

export default Trip;
