import { z } from 'zod';
import type { AreaUnit } from '@estatelens/shared-types';

export const AREA_TO_SQFT: Record<AreaUnit, number> = {
  sqft: 1,
  sqm: 10.7639104,
  sqyd: 9,
  acres: 43560,
};

export function convertToSqft(value: number, unit: AreaUnit): number {
  return value * AREA_TO_SQFT[unit];
}

export function formatCurrency(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString('en-US')}`;
  }
}

export const propertyTypeSchema = z.enum([
  'apartment',
  'independent_house',
  'villa',
  'residential_plot',
  'other',
]);

export const areaUnitSchema = z.enum(['sqft', 'sqm', 'sqyd', 'acres']);

export const furnishingStatusSchema = z.enum([
  'unfurnished',
  'semi_furnished',
  'fully_furnished',
  'unknown',
]);

export const predictionRequestSchema = z
  .object({
    country: z.string().trim().min(2, 'Country is required').max(80),
    state: z.string().trim().max(80).optional().nullable(),
    city: z.string().trim().min(2, 'City is required').max(100),
    locality: z.string().trim().min(1, 'Locality / neighborhood is required').max(140),
    postal_code: z.string().trim().max(24).optional().nullable(),
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable(),
    property_type: propertyTypeSchema,
    bedrooms: z.number().int().min(0).max(30).optional().nullable(),
    bathrooms: z.number().min(0).max(30).optional().nullable(),
    built_up_area: z.number().positive('Area must be positive').max(500000).optional().nullable(),
    carpet_area: z.number().positive('Carpet area must be positive').max(500000).optional().nullable(),
    super_built_up_area: z.number().positive('Super built-up area must be positive').max(500000).optional().nullable(),
    area_unit: areaUnitSchema.default('sqft'),
    property_age_years: z.number().min(0).max(250).optional().nullable(),
    floor_number: z.number().int().min(-5).max(150).optional().nullable(),
    total_floors: z.number().int().min(1).max(180).optional().nullable(),
    furnishing_status: furnishingStatusSchema.optional().default('unknown'),
    has_parking: z.boolean().optional().nullable(),
    has_balcony: z.boolean().optional().nullable(),
    has_lift: z.boolean().optional().nullable(),
    has_security: z.boolean().optional().nullable(),
    is_gated_community: z.boolean().optional().nullable(),
    amenities: z.array(z.string().trim().max(60)).max(25).optional().default([]),
    target_currency: z.string().trim().length(3).optional().default('USD'),
    source_url: z.string().url().optional().nullable().or(z.literal('')),
    source_platform: z.string().trim().max(60).optional().nullable(),
  })
  .refine(
    (data) =>
      (data.built_up_area != null && data.built_up_area > 0) ||
      (data.carpet_area != null && data.carpet_area > 0) ||
      (data.super_built_up_area != null && data.super_built_up_area > 0),
    {
      message: 'Provide at least one positive area measurement (built-up, carpet, or super built-up)',
      path: ['built_up_area'],
    },
  )
  .refine(
    (data) =>
      data.floor_number == null ||
      data.total_floors == null ||
      data.floor_number <= data.total_floors,
    {
      message: 'Floor number cannot exceed total building floors',
      path: ['floor_number'],
    },
  );

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const registerSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Enter a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long'),
});
