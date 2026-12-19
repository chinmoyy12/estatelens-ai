import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { formatCurrency } from '@estatelens/validation';
import type { PropertyRecord } from '@estatelens/shared-types';
import { Bookmark, Building2, Calculator, ChevronLeft, ChevronRight, ExternalLink, Search } from 'lucide-react';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';

export function ExplorePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<PropertyRecord | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const limit = 24;

  const cities = useQuery({
    queryKey: ['analytics-cities'],
    queryFn: () => apiClient.getCities(),
  });

  const propsQuery = useQuery({
    queryKey: ['properties-list', search, city, propertyType, offset],
    queryFn: () =>
      apiClient.listProperties({
        search: search || undefined,
        city: city || undefined,
        property_type: propertyType || undefined,
        limit,
        offset,
      }),
  });

  const handleSave = async (p: PropertyRecord) => {
    if (!user) {
      navigate('/auth');
      return;
    }
    await apiClient.saveProperty({
      property_id: p.id,
      title: p.address || `${p.property_type.replace('_', ' ')} in ${p.locality}`,
      country: p.country,
      city: p.city,
      locality: p.locality,
      property_type: p.property_type,
      bedrooms: p.bedrooms,
      bathrooms: p.bathrooms,
      area_sqft: p.area_sqft,
      listed_or_tx_price_usd: p.price_usd,
      price_per_sqft_usd: p.price_per_sqft_usd,
      source_url: p.source_url,
    });
    setSaveMsg(`Saved "${p.locality}" to your portfolio.`);
    setTimeout(() => setSaveMsg(null), 3000);
  };

  const total = propsQuery.data?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Explore Verified Property Records
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Browse {total.toLocaleString()} genuine government-documented property transactions with full source provenance.
        </p>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
            placeholder="Search locality, street address, or postal code..."
            className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <select
          value={city}
          onChange={(e) => {
            setCity(e.target.value);
            setOffset(0);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="">All Cities</option>
          {(cities.data?.items || []).slice(0, 25).map((c) => (
            <option key={`${c.country}-${c.city}`} value={c.city}>
              {c.city} ({c.country})
            </option>
          ))}
        </select>
        <select
          value={propertyType}
          onChange={(e) => {
            setPropertyType(e.target.value);
            setOffset(0);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="">All Property Types</option>
          <option value="apartment">Apartment / Condo</option>
          <option value="independent_house">Independent House</option>
          <option value="villa">Villa</option>
          <option value="residential_plot">Residential Plot</option>
        </select>
      </div>

      {saveMsg && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-medium text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300">
          {saveMsg}
        </div>
      )}

      {/* Results Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {propsQuery.isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading verified records...</div>
        ) : (propsQuery.data?.items || []).length === 0 ? (
          <div className="p-12 text-center">
            <Building2 className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">No properties match your filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                  <th className="px-4 py-3 font-semibold">Location</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Area</th>
                  <th className="px-4 py-3 font-semibold">Beds</th>
                  <th className="px-4 py-3 font-semibold">Transaction Price</th>
                  <th className="px-4 py-3 font-semibold">$/sq ft</th>
                  <th className="px-4 py-3 font-semibold">Source & Date</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(propsQuery.data?.items || []).map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setSelected(p)}
                    className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{p.locality}</p>
                      <p className="text-[11px] text-slate-500">
                        {p.city}, {p.country} {p.address ? `· ${p.address}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 capitalize">{p.property_type.replace('_', ' ')}</td>
                    <td className="px-4 py-3">{p.area_sqft.toLocaleString()} sq ft</td>
                    <td className="px-4 py-3">{p.bedrooms ?? '—'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      {formatCurrency(p.price_usd, 'USD')}
                      {p.original_currency !== 'USD' && (
                        <span className="block text-[10px] font-normal text-slate-400">
                          {formatCurrency(p.original_price, p.original_currency)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">{formatCurrency(p.price_per_sqft_usd, 'USD')}</td>
                    <td className="px-4 py-3 text-slate-500">
                      <div>{p.transaction_date || 'N/A'}</div>
                      <div className="text-[10px]">{p.source_name}</div>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/predict?country=${encodeURIComponent(p.country)}&city=${encodeURIComponent(
                                p.city,
                              )}&locality=${encodeURIComponent(p.locality)}&property_type=${p.property_type}&area=${
                                p.area_sqft
                              }&area_unit=sqft${p.bedrooms != null ? `&bedrooms=${p.bedrooms}` : ''}`,
                            )
                          }
                          title="Run AI valuation for similar specs"
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                        >
                          <Calculator className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSave(p)}
                          title="Save property"
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800">
          <span>
            Showing {total === 0 ? 0 : offset + 1}–{Math.min(total, offset + limit)} of {total.toLocaleString()}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - limit))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={offset + limit >= total}
              onClick={() => setOffset((o) => o + limit)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Selected Property Provenance Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => setSelected(null)}>
          <div
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-lg font-bold">{selected.locality}</h2>
            <p className="text-xs text-slate-500">
              {selected.address ? `${selected.address} · ` : ''}
              {selected.city}, {selected.country}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div><span className="text-slate-400">Verified Price:</span> <strong>{formatCurrency(selected.price_usd, 'USD')}</strong></div>
              <div><span className="text-slate-400">Original:</span> <strong>{formatCurrency(selected.original_price, selected.original_currency)}</strong></div>
              <div><span className="text-slate-400">Area:</span> <strong>{selected.area_sqft.toLocaleString()} sq ft</strong></div>
              <div><span className="text-slate-400">Transaction Date:</span> <strong>{selected.transaction_date || 'N/A'}</strong></div>
              <div><span className="text-slate-400">Source:</span> <strong>{selected.source_name}</strong></div>
              <div><span className="text-slate-400">Source Record ID:</span> <strong className="break-all">{selected.source_record_id}</strong></div>
            </div>
            {selected.source_url && (
              <a
                href={selected.source_url}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
              >
                Open Source Provenance Link <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
