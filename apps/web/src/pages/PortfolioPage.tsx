import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, Briefcase, Lock, Plus, Trash2 } from 'lucide-react';
import { apiClient } from '../lib/client';
import { useAuth } from '../lib/auth-context';

export function PortfolioPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [selectedPid, setSelectedPid] = useState<string>('');
  const [itemTitle, setItemTitle] = useState('Paris 15e Investment Apt');
  const [itemCity, setItemCity] = useState('Paris');
  const [itemVal, setItemVal] = useState('620000');
  const [itemRent, setItemRent] = useState('2200');

  const portfolios = useQuery({
    queryKey: ['portfolios'],
    queryFn: () => apiClient.listPortfolios(),
    enabled: Boolean(user),
  });

  if (!user) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Lock className="mx-auto h-10 w-10 text-slate-400" />
        <h1 className="mt-3 font-display text-xl font-bold">Sign in for Portfolio Intelligence</h1>
        <p className="mt-1 text-xs text-slate-500">Track combined valuations, rental yields, and geographic concentration risk.</p>
        <Link to="/auth" className="mt-4 inline-block rounded-lg bg-[#102A43] px-4 py-2 text-xs font-semibold text-white">
          Sign In / Register
        </Link>
      </div>
    );
  }

  const list = portfolios.data?.items || [];
  const active = list.find((p) => p.id === selectedPid) || list[0];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const created = await apiClient.createPortfolio({ name: name.trim() });
    setName('');
    setSelectedPid(created.id);
    await qc.invalidateQueries({ queryKey: ['portfolios'] });
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    await apiClient.addPortfolioItem(active.id, {
      title: itemTitle,
      country: itemCity === 'Singapore' ? 'Singapore' : itemCity === 'New York' ? 'USA' : 'France',
      city: itemCity,
      locality: itemCity,
      property_type: 'apartment',
      area_sqft: 950,
      estimated_value_usd: Number(itemVal),
      purchase_price_usd: Number(itemVal),
      monthly_rent_usd: Number(itemRent),
      annual_expenses_usd: Number(itemVal) * 0.012,
    });
    await qc.invalidateQueries({ queryKey: ['portfolios'] });
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!active) return;
    await apiClient.deletePortfolioItem(active.id, itemId);
    await qc.invalidateQueries({ queryKey: ['portfolios'] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Portfolio Intelligence</h1>
          <p className="text-sm text-slate-500">Aggregate asset valuation, net rental yield, and concentration warnings.</p>
        </div>
        <form onSubmit={handleCreate} className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="New portfolio name..."
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-[#102A43] px-3 py-2 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" /> Create
          </button>
        </form>
      </div>

      {list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <Briefcase className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-2 text-sm text-slate-500">Create your first real-estate portfolio above to begin tracking assets.</p>
        </div>
      ) : (
        active && (
          <div className="space-y-6">
            <div className="flex flex-wrap gap-2">
              {list.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPid(p.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    p.id === active.id ? 'bg-[#102A43] text-white' : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {p.name} ({p.summary.property_count})
                </button>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500">Combined Estimated Value</p>
                <p className="mt-1 text-xl font-bold">${active.summary.combined_estimated_value_usd.toLocaleString()}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500">Annual Gross Rent</p>
                <p className="mt-1 text-xl font-bold">${active.summary.annual_gross_rent_usd.toLocaleString()}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500">Annual Net Operating Income</p>
                <p className="mt-1 text-xl font-bold text-teal-700 dark:text-teal-400">${active.summary.annual_noi_usd.toLocaleString()}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs text-slate-500">Portfolio Net Yield</p>
                <p className="mt-1 text-xl font-bold">{active.summary.portfolio_net_yield_pct}%</p>
              </div>
            </div>

            {active.summary.concentration_warnings.map((w: string) => (
              <div key={w} className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0" /> {w}
              </div>
            ))}

            <form onSubmit={handleAddItem} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-5">
              <input value={itemTitle} onChange={(e) => setItemTitle(e.target.value)} placeholder="Asset title" className="rounded-lg border border-slate-300 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800" />
              <select value={itemCity} onChange={(e) => setItemCity(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800">
                <option value="Paris">Paris</option>
                <option value="Singapore">Singapore</option>
                <option value="New York">New York</option>
              </select>
              <input type="number" value={itemVal} onChange={(e) => setItemVal(e.target.value)} placeholder="Value USD" className="rounded-lg border border-slate-300 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800" />
              <input type="number" value={itemRent} onChange={(e) => setItemRent(e.target.value)} placeholder="Monthly Rent USD" className="rounded-lg border border-slate-300 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800" />
              <button type="submit" className="rounded-lg bg-teal-700 px-3 py-2 font-semibold text-white">Add Asset</button>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="py-2">Asset</th>
                    <th className="py-2">Market</th>
                    <th className="py-2">Estimated Value</th>
                    <th className="py-2">Monthly Rent</th>
                    <th className="py-2 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {active.items.map((i: Record<string, any>) => (
                    <tr key={i.id}>
                      <td className="py-2.5 font-semibold">{i.title}</td>
                      <td className="py-2.5">{i.city}, {i.country}</td>
                      <td className="py-2.5">${Number(i.estimated_value_usd).toLocaleString()}</td>
                      <td className="py-2.5">${Number(i.monthly_rent_usd).toLocaleString()}/mo</td>
                      <td className="py-2.5 text-right">
                        <button type="button" onClick={() => void handleRemoveItem(i.id)} className="text-slate-400 hover:text-rose-600">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  );
}
