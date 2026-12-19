from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import OrdinalEncoder

FEATURE_DISPLAY_NAMES: dict[str, str] = {
    "area_sqft": "Property Usable Area (sq ft)",
    "log_area_sqft": "Log Property Area",
    "bedrooms": "Number of Bedrooms",
    "bathrooms": "Number of Bathrooms",
    "property_age_years": "Property Age (Years)",
    "floor_number": "Floor Level",
    "total_floors": "Total Building Floors",
    "bedrooms_per_1000sqft": "Bedroom Density (per 1,000 sq ft)",
    "floor_ratio": "Relative Floor Position",
    "has_coordinates": "Exact Coordinates Available",
    "has_bedrooms_info": "Bedroom Count Disclosed",
    "has_age_info": "Building Age Disclosed",
    "latitude": "Geographic Latitude",
    "longitude": "Geographic Longitude",
    "tx_year": "Market Year",
    "tx_month": "Market Month",
    "amenity_count": "Amenity Score",
    "has_parking": "Parking Availability",
    "has_balcony": "Balcony",
    "has_lift": "Elevator / Lift",
    "has_security": "24/7 Security",
    "is_gated_community": "Gated Community",
    "country_te_log_price": "Country Market Price Baseline",
    "city_te_log_price": "City Market Price Level",
    "city_te_log_ppsf": "City Price-per-SqFt Level",
    "locality_te_log_price": "Locality Market Price Level",
    "locality_te_log_ppsf": "Locality Price-per-SqFt Level",
    "country_cat": "Country",
    "city_cat": "City",
    "property_type_cat": "Property Type",
    "furnishing_cat": "Furnishing Status",
    "geo_cluster_cat": "Geographic Micro-Cluster",
}

NUMERIC_FEATURES = [
    "area_sqft",
    "log_area_sqft",
    "bedrooms",
    "bathrooms",
    "property_age_years",
    "floor_number",
    "total_floors",
    "bedrooms_per_1000sqft",
    "floor_ratio",
    "has_coordinates",
    "has_bedrooms_info",
    "has_age_info",
    "latitude",
    "longitude",
    "tx_year",
    "tx_month",
    "amenity_count",
    "has_parking",
    "has_balcony",
    "has_lift",
    "has_security",
    "is_gated_community",
    "country_te_log_price",
    "city_te_log_price",
    "city_te_log_ppsf",
    "locality_te_log_price",
    "locality_te_log_ppsf",
]

CATEGORICAL_FEATURES = [
    "country_cat",
    "city_cat",
    "property_type_cat",
    "furnishing_cat",
    "geo_cluster_cat",
]

ALL_MODEL_FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES


@dataclass
class PropertyFeaturePipeline:
    """
    Leak-free preprocessing & feature engineering pipeline.
    Fit strictly on the training split; reuse identically during validation, test, and production inference.
    """

    smoothing_m: float = 15.0
    n_geo_clusters: int = 24
    global_mean_log_price: float = 0.0
    global_mean_log_ppsf: float = 0.0
    country_log_price_map: dict[str, float] = field(default_factory=dict)
    city_log_price_map: dict[str, float] = field(default_factory=dict)
    city_log_ppsf_map: dict[str, float] = field(default_factory=dict)
    locality_log_price_map: dict[str, float] = field(default_factory=dict)
    locality_log_ppsf_map: dict[str, float] = field(default_factory=dict)
    locality_counts: dict[str, int] = field(default_factory=dict)
    city_counts: dict[str, int] = field(default_factory=dict)
    geo_kmeans: KMeans | None = None
    numeric_imputer: SimpleImputer = field(
        default_factory=lambda: SimpleImputer(strategy="median", keep_empty_features=True)
    )
    categorical_encoder: OrdinalEncoder = field(
        default_factory=lambda: OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)
    )
    default_tx_year: int = 2025
    default_tx_month: int = 6

    def _prepare_base_columns(self, df: pd.DataFrame) -> pd.DataFrame:
        out = pd.DataFrame(index=df.index)
        area = pd.to_numeric(df.get("area_sqft"), errors="coerce").clip(lower=100.0)
        out["area_sqft"] = area
        out["log_area_sqft"] = np.log1p(area)

        bedrooms = pd.to_numeric(df.get("bedrooms"), errors="coerce")
        bathrooms = pd.to_numeric(df.get("bathrooms"), errors="coerce")
        age = pd.to_numeric(df.get("property_age_years"), errors="coerce").clip(lower=0.0, upper=250.0)
        floor_num = pd.to_numeric(df.get("floor_number"), errors="coerce")
        total_floors = pd.to_numeric(df.get("total_floors"), errors="coerce")

        out["bedrooms"] = bedrooms
        out["bathrooms"] = bathrooms
        out["property_age_years"] = age
        out["floor_number"] = floor_num
        out["total_floors"] = total_floors

        out["bedrooms_per_1000sqft"] = np.where(
            bedrooms.notna() & (area > 0), (bedrooms / area) * 1000.0, np.nan
        )
        out["floor_ratio"] = np.where(
            floor_num.notna() & total_floors.notna() & (total_floors > 0),
            (floor_num / total_floors).clip(0.0, 1.0),
            np.nan,
        )

        lat = pd.to_numeric(df.get("latitude"), errors="coerce")
        lon = pd.to_numeric(df.get("longitude"), errors="coerce")
        out["has_coordinates"] = (lat.notna() & lon.notna()).astype(float)
        out["has_bedrooms_info"] = bedrooms.notna().astype(float)
        out["has_age_info"] = age.notna().astype(float)
        out["latitude"] = lat
        out["longitude"] = lon

        # Market period
        tx_series = df.get("transaction_date") if "transaction_date" in df.columns else pd.Series([None] * len(df), index=df.index)
        years: list[float] = []
        months: list[float] = []
        for val in tx_series:
            s = str(val or "").strip()
            if len(s) >= 7 and s[:4].isdigit() and s[5:7].isdigit():
                years.append(float(int(s[:4])))
                months.append(float(int(s[5:7])))
            else:
                years.append(float(self.default_tx_year))
                months.append(float(self.default_tx_month))
        out["tx_year"] = years
        out["tx_month"] = months

        def _bool_col(name: str) -> pd.Series:
            if name not in df.columns:
                return pd.Series(0.0, index=df.index)
            return df[name].map(lambda v: 1.0 if v is True or str(v).lower() == "true" else 0.0).astype(float)

        out["has_parking"] = _bool_col("has_parking")
        out["has_balcony"] = _bool_col("has_balcony")
        out["has_lift"] = _bool_col("has_lift")
        out["has_security"] = _bool_col("has_security")
        out["is_gated_community"] = _bool_col("is_gated_community")
        out["amenity_count"] = (
            out["has_parking"] + out["has_balcony"] + out["has_lift"] + out["has_security"] + out["is_gated_community"]
        )

        out["_country"] = df["country"].fillna("unknown").astype(str).str.strip().str.lower()
        out["_city"] = df["city"].fillna("unknown").astype(str).str.strip().str.lower()
        out["_locality"] = df["locality"].fillna("unknown").astype(str).str.strip().str.lower()
        out["_property_type"] = df["property_type"].fillna("other").astype(str).str.strip().str.lower()
        out["_furnishing"] = (
            df["furnishing_status"].fillna("unknown").astype(str).str.strip().str.lower()
            if "furnishing_status" in df.columns
            else pd.Series("unknown", index=df.index)
        )
        return out

    def _smoothed_map(
        self,
        keys: pd.Series,
        values: pd.Series,
        prior: float | pd.Series,
    ) -> tuple[dict[str, float], dict[str, int]]:
        frame = pd.DataFrame({"k": keys, "v": values, "p": prior})
        grouped = frame.groupby("k", sort=False).agg(cnt=("v", "count"), mean=("v", "mean"), prior=("p", "mean"))
        smoothed = (grouped["cnt"] * grouped["mean"] + self.smoothing_m * grouped["prior"]) / (
            grouped["cnt"] + self.smoothing_m
        )
        return smoothed.to_dict(), grouped["cnt"].astype(int).to_dict()

    def fit(self, train_df: pd.DataFrame, y_log_price: np.ndarray) -> PropertyFeaturePipeline:
        base = self._prepare_base_columns(train_df)
        now = datetime.now(UTC)
        self.default_tx_year = int(np.nanmedian(base["tx_year"])) if not base["tx_year"].isna().all() else now.year
        self.default_tx_month = int(np.nanmedian(base["tx_month"])) if not base["tx_month"].isna().all() else now.month

        log_price = pd.Series(y_log_price, index=train_df.index)
        log_ppsf = np.log1p(np.expm1(log_price) / base["area_sqft"].clip(lower=100.0))

        self.global_mean_log_price = float(log_price.mean())
        self.global_mean_log_ppsf = float(log_ppsf.mean())

        self.country_log_price_map, _ = self._smoothed_map(base["_country"], log_price, self.global_mean_log_price)

        city_key = base["_country"] + "|" + base["_city"]
        city_prior = base["_country"].map(lambda c: self.country_log_price_map.get(c, self.global_mean_log_price))
        self.city_log_price_map, self.city_counts = self._smoothed_map(city_key, log_price, city_prior)
        self.city_log_ppsf_map, _ = self._smoothed_map(city_key, log_ppsf, self.global_mean_log_ppsf)

        loc_key = city_key + "|" + base["_locality"]
        loc_prior_price = city_key.map(lambda c: self.city_log_price_map.get(c, self.global_mean_log_price))
        loc_prior_ppsf = city_key.map(lambda c: self.city_log_ppsf_map.get(c, self.global_mean_log_ppsf))
        self.locality_log_price_map, self.locality_counts = self._smoothed_map(loc_key, log_price, loc_prior_price)
        self.locality_log_ppsf_map, _ = self._smoothed_map(loc_key, log_ppsf, loc_prior_ppsf)

        coord_mask = base["latitude"].notna() & base["longitude"].notna()
        if coord_mask.sum() >= self.n_geo_clusters:
            coords = base.loc[coord_mask, ["latitude", "longitude"]].to_numpy()
            self.geo_kmeans = KMeans(n_clusters=self.n_geo_clusters, random_state=42, n_init=10)
            self.geo_kmeans.fit(coords)
        else:
            self.geo_kmeans = None

        enriched = self._apply_mappings(base)
        self.numeric_imputer.fit(enriched[NUMERIC_FEATURES])
        self.categorical_encoder.fit(enriched[CATEGORICAL_FEATURES])
        return self

    def fit_transform_train(
        self,
        train_df: pd.DataFrame,
        y_log_price: np.ndarray,
        groups: pd.Series,
        n_splits: int = 5,
    ) -> pd.DataFrame:
        """Fit pipeline on full train_df for inference, while generating leak-free OOF target encodings for train rows."""
        from sklearn.model_selection import GroupKFold

        self.fit(train_df, y_log_price)
        base = self._prepare_base_columns(train_df)
        enriched = self._apply_mappings(base)

        te_cols = [
            "country_te_log_price",
            "city_te_log_price",
            "city_te_log_ppsf",
            "locality_te_log_price",
            "locality_te_log_ppsf",
        ]
        oof_frame = pd.DataFrame(index=train_df.index, columns=te_cols, dtype=float)
        gkf = GroupKFold(n_splits=min(n_splits, max(2, groups.nunique())))

        for tr_idx, oof_idx in gkf.split(train_df, y_log_price, groups):
            fold_pipe = PropertyFeaturePipeline(smoothing_m=self.smoothing_m, n_geo_clusters=self.n_geo_clusters)
            fold_pipe.fit(train_df.iloc[tr_idx], y_log_price[tr_idx])
            fold_base = fold_pipe._prepare_base_columns(train_df.iloc[oof_idx])
            fold_enriched = fold_pipe._apply_mappings(fold_base)
            oof_frame.iloc[oof_idx] = fold_enriched[te_cols].to_numpy()

        for col in te_cols:
            enriched[col] = oof_frame[col].astype(float)

        self.numeric_imputer.fit(enriched[NUMERIC_FEATURES])
        num_arr = self.numeric_imputer.transform(enriched[NUMERIC_FEATURES])
        cat_arr = self.categorical_encoder.transform(enriched[CATEGORICAL_FEATURES])
        num_df = pd.DataFrame(num_arr, columns=NUMERIC_FEATURES, index=train_df.index)
        cat_df = pd.DataFrame(cat_arr, columns=CATEGORICAL_FEATURES, index=train_df.index)
        return pd.concat([num_df, cat_df], axis=1)

    def _apply_mappings(self, base: pd.DataFrame) -> pd.DataFrame:
        out = base.copy()
        city_key = out["_country"] + "|" + out["_city"]
        loc_key = city_key + "|" + out["_locality"]

        out["country_te_log_price"] = out["_country"].map(
            lambda c: self.country_log_price_map.get(c, self.global_mean_log_price)
        )
        out["city_te_log_price"] = [
            self.city_log_price_map.get(ck, cp)
            for ck, cp in zip(city_key, out["country_te_log_price"], strict=True)
        ]
        out["city_te_log_ppsf"] = city_key.map(lambda ck: self.city_log_ppsf_map.get(ck, self.global_mean_log_ppsf))
        out["locality_te_log_price"] = [
            self.locality_log_price_map.get(lk, cp)
            for lk, cp in zip(loc_key, out["city_te_log_price"], strict=True)
        ]
        out["locality_te_log_ppsf"] = [
            self.locality_log_ppsf_map.get(lk, cp)
            for lk, cp in zip(loc_key, out["city_te_log_ppsf"], strict=True)
        ]

        out["country_cat"] = out["_country"]
        out["city_cat"] = out["_city"]
        out["property_type_cat"] = out["_property_type"]
        out["furnishing_cat"] = out["_furnishing"]

        if self.geo_kmeans is not None:
            coord_mask = out["latitude"].notna() & out["longitude"].notna()
            clusters = np.full(len(out), "no_coords", dtype=object)
            if coord_mask.any():
                preds = self.geo_kmeans.predict(out.loc[coord_mask, ["latitude", "longitude"]].to_numpy())
                clusters[coord_mask.to_numpy()] = [f"cluster_{int(c)}" for c in preds]
            out["geo_cluster_cat"] = clusters
        else:
            out["geo_cluster_cat"] = "no_coords"

        return out

    def transform(self, df: pd.DataFrame) -> pd.DataFrame:
        base = self._prepare_base_columns(df)
        enriched = self._apply_mappings(base)
        num_arr = self.numeric_imputer.transform(enriched[NUMERIC_FEATURES])
        cat_arr = self.categorical_encoder.transform(enriched[CATEGORICAL_FEATURES])

        num_df = pd.DataFrame(num_arr, columns=NUMERIC_FEATURES, index=df.index)
        cat_df = pd.DataFrame(cat_arr, columns=CATEGORICAL_FEATURES, index=df.index)
        return pd.concat([num_df, cat_df], axis=1)

    def get_location_support(self, country: str, city: str, locality: str) -> tuple[int, int]:
        ck = f"{country.strip().lower()}|{city.strip().lower()}"
        lk = f"{ck}|{locality.strip().lower()}"
        return self.city_counts.get(ck, 0), self.locality_counts.get(lk, 0)

    def metadata_summary(self) -> dict[str, Any]:
        return {
            "feature_count": len(ALL_MODEL_FEATURES),
            "numeric_features": NUMERIC_FEATURES,
            "categorical_features": CATEGORICAL_FEATURES,
            "known_countries": len(self.country_log_price_map),
            "known_cities": len(self.city_counts),
            "known_localities": len(self.locality_counts),
        }
