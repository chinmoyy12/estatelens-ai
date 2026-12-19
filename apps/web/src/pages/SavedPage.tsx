import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { formatCurrency } from '@estatelens/validation';
import { Bookmark, Heart, Lock, Trash2 } from 'lucide-react';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';

export function SavedPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const saved = useQuery({
    queryKey: ['saved-properties'],
    queryFn: () => apiClient.listSavedProperties(),
    enabled: Boolean(user),
  });

  if (!user) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Lock className="mx-auto h-10 w-10 text-slate-400" />
        <h1 className="mt-3 font-display text-xl font-bold">Sign in to view Saved Properties</h1>
        <p className="mt-1 text-xs text-slate-500">
          Your saved properties synchronize across the web application and the browser extension.
        </p>
        <Link
          to="/auth"
          className="mt-4 inline-block rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white"
        >
          Sign In / Register
        </Link>
      </div>
    );
  }

  const handleToggleFav = async (id: string) => {
    await apiClient.toggleFavoriteSaved(id);
    await qc.invalidateQueries({ queryKey: ['saved-properties'] });
  };

  const handleDelete = async (id: string) => {
    await apiClient.deleteSavedProperty(id);
    await qc.invalidateQueries({ queryKey: ['saved-properties'] });
  };

  const handleSaveNotes = async (id: string) => {
    await apiClient.updateSavedNotes(id, noteDraft);
    setEditingNotesId(null);
    await qc.invalidateQueries({ queryKey: ['saved-properties'] });
  };

  const items = saved.data?.items || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Saved Properties</h1>
          <p className="text-sm text-slate-500">Synchronized across your EstateLens web & browser extension sessions.</p>
        </div>
        <Link to="/compare" className="rounded-lg bg-[#102A43] px-3.5 py-2 text-xs font-semibold text-white">
          Compare Saved Properties
        </Link>
      </div>

      {saved.isLoading ? (
        <div className="text-sm text-slate-500">Loading saved portfolio...</div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <Bookmark className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">No saved properties yet</p>
          <Link
            to="/predict"
            className="mt-3 inline-block rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white"
          >
            Run an AI Valuation
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">{item.title}</h2>
                    <p className="text-xs text-slate-500">
                      {item.locality}, {item.city}, {item.country}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleFav(item.id)}
                      aria-label="Toggle favorite"
                      className={`rounded-md p-1.5 ${
                        item.is_favorite ? 'text-rose-600' : 'text-slate-400 hover:text-rose-600'
                      }`}
                    >
                      <Heart className="h-4 w-4" fill={item.is_favorite ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      aria-label="Remove saved property"
                      className="rounded-md p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
                  <div>
                    <span className="text-slate-400">Estimate / Price</span>
                    <p className="font-bold text-teal-700 dark:text-teal-400">
                      {item.estimated_price_usd
                        ? formatCurrency(item.estimated_price_usd, 'USD')
                        : item.listed_or_tx_price_usd
                          ? formatCurrency(item.listed_or_tx_price_usd, 'USD')
                          : 'N/A'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Area</span>
                    <p className="font-semibold">{item.area_sqft.toLocaleString()} sq ft</p>
                  </div>
                  <div>
                    <span className="text-slate-400">Type / Beds</span>
                    <p className="font-semibold capitalize">
                      {item.property_type.replace('_', ' ')} · {item.bedrooms ?? '—'} BR
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  {editingNotesId === item.id ? (
                    <div className="flex gap-2">
                      <input
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                        placeholder="Add investment notes..."
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveNotes(item.id)}
                        className="rounded-lg bg-teal-700 px-3 py-1 text-xs font-semibold text-white"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNotesId(item.id);
                        setNoteDraft(item.notes || '');
                      }}
                      className="text-left text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      {item.notes ? `Note: ${item.notes}` : '+ Add personal notes'}
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <span className="text-slate-400">Saved {item.created_at.slice(0, 10)}</span>
                {item.prediction_id && (
                  <Link
                    to={`/predict?id=${item.prediction_id}`}
                    className="font-semibold text-teal-700 hover:underline dark:text-teal-400"
                  >
                    Revisit Full Valuation →
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
