import Joi from 'joi';

export interface ProfileData {
  userId: string;
  email: string;
  name: string;
  phoneNumber?: string | null;
  nationality?: string | null;
  dateOfBirth?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

const profileSchema = Joi.object({
  userId: Joi.string().required(),
  email: Joi.string().email().required(),
  name: Joi.string().min(1).max(100).required(),
  phoneNumber: Joi.string()
    .pattern(/^\+?[1-9]\d{1,14}$/)
    .optional()
    .allow(''),
  nationality: Joi.string().max(100).optional().allow(''),
  dateOfBirth: Joi.string().isoDate().optional().allow(''),
  createdAt: Joi.string().isoDate().optional(),
  updatedAt: Joi.string().isoDate().optional(),
});

class Profile {
  userId: string;
  email: string;
  name: string;
  phoneNumber: string | null;
  nationality: string | null;
  dateOfBirth: string | null;
  createdAt: string;
  updatedAt: string;

  constructor(data: ProfileData) {
    this.userId = data.userId;
    this.email = data.email;
    this.name = data.name;
    this.phoneNumber = data.phoneNumber || null;
    this.nationality = data.nationality || null;
    this.dateOfBirth = data.dateOfBirth || null;
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
  }

  static validate(data: unknown): Joi.ValidationResult {
    return profileSchema.validate(data, { abortEarly: false, stripUnknown: true });
  }
}

export default Profile;
