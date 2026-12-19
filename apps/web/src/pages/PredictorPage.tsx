import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { predictionRequestSchema } from '@estatelens/validation';
import type { PredictionRequest, PredictionResponse } from '@estatelens/shared-types';
import { Calculator, Loader2, MapPin, Sparkles } from 'lucide-react';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';
import { PredictionResultView } from '../components/PredictionResultView';

const PRESETS: Array<{ label: string; values: Partial<PredictionRequest> }> = [
  {
    label: 'New York Condo (Manhattan)',
    values: {
      country: 'USA',
      state: 'NY',
      city: 'New York',
      locality: 'Manhattan - Upper East Side',
      postal_code: '10021',
      property_type: 'apartment',
      bedrooms: 2,
      bathrooms: 2,
      built_up_area: 1250,
      area_unit: 'sqft',
      property_age_years: 25,
      has_lift: true,
      has_security: true,
      target_currency: 'USD',
    },
  },
  {
    label: 'Singapore 4-Room HDB (Tampines)',
    values: {
      country: 'Singapore',
      state: 'Singapore',
      city: 'Singapore',
      locality: 'Tampines',
      postal_code: '',
      property_type: 'apartment',
      bedrooms: 3,
      bathrooms: 2,
      built_up_area: 93,
      area_unit: 'sqm',
      property_age_years: 12,
      floor_number: 8,
      total_floors: 16,
      has_lift: true,
      target_currency: 'SGD',
    },
  },
  {
    label: 'Paris Apartment (15e Arrondissement)',
    values: {
      country: 'France',
      state: 'Paris (Île-de-France)',
      city: 'Paris',
      locality: 'Paris 15E Arrondissement',
      postal_code: '75015',
      latitude: 48.8422,
      longitude: 2.299,
      property_type: 'apartment',
      bedrooms: 2,
      bathrooms: 1,
      built_up_area: 68,
      area_unit: 'sqm',
      property_age_years: 45,
      has_lift: true,
      target_currency: 'EUR',
    },
  },
];

export function PredictorPage() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const predictionIdParam = searchParams.get('id');
  const [result, setResult] = useState<PredictionResponse | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const existingQuery = useQuery({
    queryKey: ['prediction', predictionIdParam],
    queryFn: () => apiClient.getPrediction(predictionIdParam!),
    enabled: Boolean(predictionIdParam),
  });

  useEffect(() => {
    if (existingQuery.data) {
      setResult(existingQuery.data);
    }
  }, [existingQuery.data]);

  const form = useForm<PredictionRequest>({
    resolver: zodResolver(predictionRequestSchema),
    defaultValues: {
      country: searchParams.get('country') || user?.preferences.default_country || 'USA',
      state: searchParams.get('state') || 'NY',
      city: searchParams.get('city') || user?.preferences.default_city || 'New York',
      locality: searchParams.get('locality') || 'Brooklyn - Williamsburg',
      postal_code: searchParams.get('postal_code') || '11211',
      property_type: (searchParams.get('property_type') as PredictionRequest['property_type']) || 'apartment',
      bedrooms: searchParams.get('bedrooms') ? Number(searchParams.get('bedrooms')) : 2,
      bathrooms: 2,
      built_up_area: searchParams.get('area') ? Number(searchParams.get('area')) : 1150,
      area_unit: (searchParams.get('area_unit') as PredictionRequest['area_unit']) || user?.preferences.preferred_area_unit || 'sqft',
      property_age_years: 15,
      floor_number: 4,
      total_floors: 12,
      furnishing_status: 'semi_furnished',
      has_parking: false,
      has_balcony: true,
      has_lift: true,
      has_security: false,
      is_gated_community: false,
      amenities: [],
      target_currency: user?.preferences.preferred_currency || 'USD',
      source_platform: 'web_app',
    },
  });

  const onSubmit = form.handleSubmit(async (data) => {
    setApiError(null);
    try {
      const res = await apiClient.predict(data);
      setResult(res);
    } catch (e) {
      setApiError(e instanceof Error ? e.message : 'Prediction failed');
    }
  });

  const applyPreset = (preset: Partial<PredictionRequest>) => {
    Object.entries(preset).forEach(([k, v]) => {
      form.setValue(k as keyof PredictionRequest, v as never);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            AI Property Price Predictor
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Generate calibrated valuations with local SHAP explanations and verified transaction comparables.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p.values)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <Sparkles className="h-3.5 w-3.5 text-teal-600" />
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Property Input Form */}
        <form
          onSubmit={onSubmit}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 xl:col-span-5"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <MapPin className="h-4 w-4 text-teal-600" />
            <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
              Location & Market
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Country *</label>
              <input
                {...form.register('country')}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
              {form.formState.errors.country && (
                <p className="mt-1 text-xs text-rose-600">{form.formState.errors.country.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">State / Region</label>
              <input
                {...form.register('state')}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">City *</label>
              <input
                {...form.register('city')}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
              {form.formState.errors.city && (
                <p className="mt-1 text-xs text-rose-600">{form.formState.errors.city.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Locality / Neighborhood *</label>
              <input
                {...form.register('locality')}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
              {form.formState.errors.locality && (
                <p className="mt-1 text-xs text-rose-600">{form.formState.errors.locality.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Postal / ZIP Code</label>
              <input
                {...form.register('postal_code')}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Output Currency</label>
              <select
                {...form.register('target_currency')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="USD">USD ($)</option>
                <option value="SGD">SGD (S$)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="INR">INR (₹)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Historical Valuation Date (Optional — prevents future leakage)
              </label>
              <input
                type="date"
                {...form.register('valuation_date')}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 border-b border-slate-100 pt-2 pb-3 dark:border-slate-800">
            <Calculator className="h-4 w-4 text-teal-600" />
            <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
              Property Specifications
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Property Type *</label>
              <select
                {...form.register('property_type')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="apartment">Apartment / Condo</option>
                <option value="independent_house">Independent House</option>
                <option value="villa">Villa</option>
                <option value="residential_plot">Residential Plot</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Furnishing</label>
              <select
                {...form.register('furnishing_status')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="unknown">Unspecified</option>
                <option value="unfurnished">Unfurnished</option>
                <option value="semi_furnished">Semi-Furnished</option>
                <option value="fully_furnished">Fully Furnished</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Built-up Area *</label>
              <input
                type="number"
                step="any"
                {...form.register('built_up_area', { setValueAs: (v) => (v === '' ? null : Number(v)) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
              {form.formState.errors.built_up_area && (
                <p className="mt-1 text-xs text-rose-600">{form.formState.errors.built_up_area.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Area Unit *</label>
              <select
                {...form.register('area_unit')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="sqft">Square Feet (sq ft)</option>
                <option value="sqm">Square Metres (sq m)</option>
                <option value="sqyd">Square Yards (sq yd)</option>
                <option value="acres">Acres</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Bedrooms</label>
              <input
                type="number"
                {...form.register('bedrooms', { setValueAs: (v) => (v === '' ? null : Number(v)) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Bathrooms</label>
              <input
                type="number"
                step="0.5"
                {...form.register('bathrooms', { setValueAs: (v) => (v === '' ? null : Number(v)) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Property Age (Years)</label>
              <input
                type="number"
                {...form.register('property_age_years', { setValueAs: (v) => (v === '' ? null : Number(v)) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Floor</label>
                <input
                  type="number"
                  {...form.register('floor_number', { setValueAs: (v) => (v === '' ? null : Number(v)) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Total Floors</label>
                <input
                  type="number"
                  {...form.register('total_floors', { setValueAs: (v) => (v === '' ? null : Number(v)) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            {form.formState.errors.floor_number && (
              <p className="col-span-2 text-xs text-rose-600">{form.formState.errors.floor_number.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs sm:grid-cols-3">
            {[
              ['has_parking', 'Parking'],
              ['has_balcony', 'Balcony'],
              ['has_lift', 'Lift / Elevator'],
              ['has_security', '24/7 Security'],
              ['is_gated_community', 'Gated Community'],
            ].map(([name, label]) => (
              <label key={name} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 dark:border-slate-700">
                <input type="checkbox" {...form.register(name as keyof PredictionRequest)} className="rounded text-teal-600" />
                <span>{label}</span>
              </label>
            ))}
          </div>

          {apiError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {apiError}
            </div>
          )}

          <button
            type="submit"
            disabled={form.formState.isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#102A43] py-3 text-sm font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-60"
          >
            {form.formState.isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />}
            {form.formState.isSubmitting ? 'Running Production ML Model...' : 'Predict Property Value'}
          </button>
        </form>

        {/* Results Panel */}
        <div className="xl:col-span-7">
          {result ? (
            <PredictionResultView prediction={result} />
          ) : (
            <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center dark:border-slate-700 dark:bg-slate-900/40">
              <Calculator className="h-12 w-12 text-slate-300 dark:text-slate-600" />
              <h3 className="mt-4 font-display text-lg font-semibold text-slate-800 dark:text-slate-200">
                Ready for Real-Time Valuation
              </h3>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Enter property specifications or choose a market preset, then click{' '}
                <strong>Predict Property Value</strong> to run our conformal XGBoost + SHAP valuation engine.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
