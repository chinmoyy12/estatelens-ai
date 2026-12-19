export type PropertyType =
  | 'apartment'
  | 'independent_house'
  | 'villa'
  | 'residential_plot'
  | 'other';

export type AreaUnit = 'sqft' | 'sqm' | 'sqyd' | 'acres';

export type FurnishingStatus =
  | 'unfurnished'
  | 'semi_furnished'
  | 'fully_furnished'
  | 'unknown';

export type PriceCategory =
  | 'verified_transaction'
  | 'asking_price'
  | 'rental_price';

export interface UserPreferences {
  preferred_currency: string;
  preferred_area_unit: AreaUnit;
  theme: 'light' | 'dark' | 'system';
  default_country?: string | null;
  default_city?: string | null;
  extension_auto_detect: boolean;
  consent_analytics: boolean;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
  preferences: UserPreferences;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: 'bearer';
  expires_in: number;
  user: User;
}

export interface PredictionRequest {
  country: string;
  state?: string | null;
  city: string;
  locality: string;
  postal_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  property_type: PropertyType;
  bedrooms?: number | null;
  bathrooms?: number | null;
  built_up_area?: number | null;
  carpet_area?: number | null;
  super_built_up_area?: number | null;
  area_unit: AreaUnit;
  property_age_years?: number | null;
  floor_number?: number | null;
  total_floors?: number | null;
  furnishing_status?: FurnishingStatus;
  has_parking?: boolean | null;
  has_balcony?: boolean | null;
  has_lift?: boolean | null;
  has_security?: boolean | null;
  is_gated_community?: boolean | null;
  amenities?: string[];
  target_currency?: string;
  valuation_date?: string | null;
  source_url?: string | null;
  source_platform?: string | null;
}

export interface ShapFactor {
  feature: string;
  display_name: string;
  feature_value: string;
  impact_usd: number;
  direction: 'positive' | 'negative' | 'neutral';
  explanation: string;
}

export interface ComparableProperty {
  id: string;
  source_name: string;
  source_url?: string | null;
  city: string;
  state?: string | null;
  locality: string;
  country: string;
  property_type: PropertyType;
  bedrooms?: number | null;
  bathrooms?: number | null;
  area_sqft: number;
  price_usd: number;
  original_price: number;
  original_currency: string;
  price_per_sqft_usd: number;
  price_category: PriceCategory;
  transaction_date?: string | null;
  collected_at: string;
  similarity_score: number;
  distance_km?: number | null;
}

export interface LocationMarketStats {
  city: string;
  locality: string;
  country: string;
  record_count: number;
  median_price_usd?: number | null;
  mean_price_usd?: number | null;
  median_price_per_sqft_usd?: number | null;
  city_median_price_per_sqft_usd?: number | null;
  coverage_level: 'high' | 'moderate' | 'low' | 'insufficient';
}

export interface PredictionResponse {
  id: string;
  created_at: string;
  valuation_date?: string;
  input_summary: PredictionRequest;
  normalized_area_sqft: number;
  currency: string;
  fx_rate_from_usd: number;
  expected_price: number;
  lower_price: number;
  upper_price: number;
  expected_price_usd: number;
  lower_price_usd: number;
  upper_price_usd: number;
  price_per_sqft: number;
  price_per_sqm: number;
  confidence_level: number;
  empirical_coverage: number;
  evidence_confidence_score?: { score: number; tier: string };
  quantile_band_usd?: { q10_usd: number; q90_usd: number } | null;
  model_disagreement?: {
    peer_predictions: Array<{ model_name: string; predicted_usd: number }>;
    std_usd: number;
    spread_pct: number;
    agreement_level: 'high' | 'moderate' | 'low';
  };
  ood_assessment?: {
    is_ood: boolean;
    ood_decision_score: number;
    reasons: string[];
    review_required: boolean;
  };
  review_required?: boolean;
  interval_interpretation: string;
  data_coverage_warning?: string | null;
  missing_feature_warnings: string[];
  model_limitations: string[];
  disclaimer: string;
  property_strengths: string[];
  shap_factors: ShapFactor[];
  comparable_properties: ComparableProperty[];
  location_stats: LocationMarketStats;
  model_version: string;
  model_name: string;
  dataset_version: string;
  data_freshness: {
    latest_transaction_date?: string | null;
    latest_collection_date?: string | null;
    price_category_label: string;
  };
}

export interface PropertyRecord {
  id: string;
  source_name: string;
  source_record_id: string;
  source_url?: string | null;
  country: string;
  state?: string | null;
  city: string;
  locality: string;
  postal_code?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  property_type: PropertyType;
  bedrooms?: number | null;
  bathrooms?: number | null;
  area_sqft: number;
  original_area: number;
  original_area_unit: AreaUnit;
  property_age_years?: number | null;
  floor_number?: number | null;
  total_floors?: number | null;
  price_usd: number;
  original_price: number;
  original_currency: string;
  price_per_sqft_usd: number;
  price_category: PriceCategory;
  transaction_date?: string | null;
  collected_at: string;
  quality_status: string;
  is_saved?: boolean;
}

export interface SavedProperty {
  id: string;
  property_id?: string | null;
  prediction_id?: string | null;
  title: string;
  notes?: string | null;
  is_favorite: boolean;
  country: string;
  city: string;
  locality: string;
  property_type: PropertyType;
  bedrooms?: number | null;
  bathrooms?: number | null;
  area_sqft: number;
  estimated_price_usd?: number | null;
  listed_or_tx_price_usd?: number | null;
  price_per_sqft_usd?: number | null;
  source_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PredictionHistoryItem {
  id: string;
  created_at: string;
  country: string;
  city: string;
  locality: string;
  property_type: PropertyType;
  area_sqft: number;
  bedrooms?: number | null;
  expected_price_usd: number;
  lower_price_usd: number;
  upper_price_usd: number;
  currency: string;
  expected_price: number;
  model_version: string;
  model_name: string;
  source_platform?: string | null;
}

export interface DataQualityMetrics {
  total_imported_records: number;
  unique_property_records: number;
  duplicate_records: number;
  validated_records: number;
  rejected_records: number;
  missing_price_records: number;
  incomplete_location_records: number;
  usable_ml_records: number;
  earliest_collection_date?: string | null;
  latest_collection_date?: string | null;
  earliest_transaction_date?: string | null;
  latest_transaction_date?: string | null;
  meets_5000_threshold: boolean;
  records_by_city: Array<{ name: string; count: number }>;
  records_by_property_type: Array<{ name: string; count: number }>;
  records_by_source: Array<{ name: string; count: number; price_category: PriceCategory }>;
  rejection_reasons: Array<{ reason: string; count: number }>;
}

export interface ModelMetricEntry {
  model_name: string;
  mae_usd: number;
  rmse_usd: number;
  r2: number;
  median_ae_usd: number;
  mape_pct: number;
  smape_pct: number;
  cv_mae_usd?: number | null;
  cv_r2?: number | null;
  training_seconds: number;
  inference_ms_per_row: number;
  is_selected: boolean;
}

export interface ModelPerformancePayload {
  active_model_name: string;
  active_model_version: string;
  dataset_version: string;
  trained_at: string;
  train_size: number;
  validation_size: number;
  test_size: number;
  target_type: PriceCategory;
  conformal_alpha: number;
  empirical_interval_coverage: number;
  mean_interval_width_usd: number;
  test_metrics: ModelMetricEntry;
  candidate_comparison: ModelMetricEntry[];
  segment_performance: Array<{
    segment_type: string;
    segment_value: string;
    count: number;
    mae_usd: number;
    rmse_usd: number;
    r2: number;
  }>;
  global_feature_importance: Array<{
    feature: string;
    display_name: string;
    importance: number;
  }>;
  drift_status: {
    status: 'healthy' | 'watch' | 'drift_detected';
    last_checked_at: string;
    notes: string;
  };
}

export interface LiveFxRates {
  base: string;
  status: string;
  source: string;
  as_of_date: string;
  fetched_at: string;
  rates: Record<string, number>;
}

export interface AnalyticsOverview {
  total_properties: number;
  total_cities: number;
  total_localities: number;
  total_predictions_run: number;
  saved_properties_count: number;
  median_price_usd: number;
  median_price_per_sqft_usd: number;
  latest_transaction_date?: string | null;
  latest_collection_date?: string | null;
  active_model_name: string;
  active_model_version: string;
  fx_rates?: LiveFxRates;
  server_timestamp?: string;
  price_category_breakdown: Array<{ category: PriceCategory; count: number }>;
  recent_predictions: PredictionHistoryItem[];
}

export interface CityMarketMetric {
  country: string;
  city: string;
  record_count: number;
  median_price_usd: number;
  mean_price_usd: number;
  median_price_per_sqft_usd: number;
  price_category: PriceCategory;
  latest_transaction_date?: string | null;
}

export interface LocalityMarketMetric {
  country: string;
  city: string;
  locality: string;
  record_count: number;
  median_price_usd: number;
  median_price_per_sqft_usd: number;
  min_price_usd: number;
  max_price_usd: number;
  latitude?: number | null;
  longitude?: number | null;
}

export interface MarketTrendPoint {
  period: string;
  record_count: number;
  median_price_usd: number;
  mean_price_usd: number;
  median_price_per_sqft_usd: number;
  price_category: PriceCategory;
}
