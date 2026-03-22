import Joi from 'joi';

export interface PassportData {
  userId: string;
  passportNumber: string;
  issuingCountry: string;
  issueDate: string;
  expirationDate: string;
  status?: 'valid' | 'expired' | 'expiring_soon';
  createdAt?: string;
  updatedAt?: string;
}

const passportSchema = Joi.object({
  userId: Joi.string().required(),
  passportNumber: Joi.string().min(3).max(20).required(),
  issuingCountry: Joi.string().min(1).max(100).required(),
  issueDate: Joi.string().isoDate().required(),
  expirationDate: Joi.string().isoDate().required(),
  status: Joi.string()
    .valid('valid', 'expired', 'expiring_soon')
    .default('valid'),
  createdAt: Joi.string().isoDate().optional(),
  updatedAt: Joi.string().isoDate().optional(),
});

class Passport {
  userId: string;
  passportNumber: string;
  issuingCountry: string;
  issueDate: string;
  expirationDate: string;
  status: string;
  createdAt: string;
  updatedAt: string;

  constructor(data: PassportData) {
    this.userId = data.userId;
    this.passportNumber = data.passportNumber;
    this.issuingCountry = data.issuingCountry;
    this.issueDate = data.issueDate;
    this.expirationDate = data.expirationDate;
    this.status = data.status || 'valid';
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
  }

  static validate(data: unknown): Joi.ValidationResult {
    return passportSchema.validate(data, { abortEarly: false, stripUnknown: true });
  }
}

export default Passport;
