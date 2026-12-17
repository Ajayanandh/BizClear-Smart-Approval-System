import React, { useState, useEffect } from 'react';
import { useBusiness } from '../../context/BusinessContext';
import { useNotification } from '../../context/NotificationContext';
import { simulatorService } from '../../services/simulatorService';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { AlertTriangle, Play, Plus, Minus, ArrowRight, RefreshCw, Info } from 'lucide-react';

const FIELD_CONFIGS = [
  { key: 'employees', label: 'Number of Employees', type: 'number', placeholder: 'e.g. 50', hint: 'Total workforce including contract workers' },
  { key: 'factory', label: 'Has Factory / Manufacturing Plant', type: 'boolean', hint: 'Operates a factory or manufacturing facility' },
  { key: 'pollution_category', label: 'Pollution Category', type: 'select',
    options: ['White', 'Green', 'Orange', 'Red'],
    hint: 'TNPCB environmental classification' },
  { key: 'boiler', label: 'Uses Steam Boiler / Pressure Vessel', type: 'boolean', hint: 'Has installed steam boiler or high-pressure vessel' },
  { key: 'hazardous_materials', label: 'Handles Hazardous Materials', type: 'boolean', hint: 'Stores or processes hazardous chemicals/solvents' },
  { key: 'import_export', label: 'Import / Export Operations', type: 'boolean', hint: 'Engages in international trade' },
  { key: 'industry', label: 'Industry / Sector', type: 'text', placeholder: 'e.g. Food Processing', hint: 'Primary business sector' },
  { key: 'investment', label: 'Total Investment (₹)', type: 'number', placeholder: 'e.g. 5000000', hint: 'Total capital investment in the enterprise' },
  { key: 'land_type', label: 'Land Type', type: 'select',
    options: ['Industrial', 'SIPCOT', 'SIDCO', 'SEZ', 'Other'],
    hint: 'Type of land/estate where business operates' },
  { key: 'production_capacity', label: 'Production Capacity', type: 'text', placeholder: 'e.g. 500 MT/month', hint: 'Monthly production output' },
];

function DiffSection({ title, items, color, emptyMsg, icon }) {
  if (!items || items.length === 0) {
    return (
      <div className={`rounded-xl border p-4 ${color.empty}`}>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-lg">{icon}</span>
          <h3 className={`text-sm font-bold ${color.title}`}>{title}</h3>
          <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${color.badge}`}>0</span>
        </div>
        <p className="text-xs text-[#66757A]">{emptyMsg}</p>
      </div>
    );
  }

  return (
    <div className={`rounded-xl border p-4 ${color.bg}`}>
      <div className="flex items-center gap-2 mb-3">
        <span className="text-lg">{icon}</span>
        <h3 className={`text-sm font-bold ${color.title}`}>{title}</h3>
        <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${color.badge}`}>{items.length}</span>
      </div>
      <div className="space-y-2">
        {items.map((item, i) => (
          <div key={i} className={`rounded-lg p-3 ${color.item}`}>
            <p className="text-xs font-bold text-[#172126]">{item.approval_name}</p>
            <p className="text-xs text-[#66757A] mt-0.5">{item.authority}</p>
            {item.why_triggered && <p className="text-[10px] text-[#006B68] mt-1 font-medium">{item.why_triggered}</p>}
            {item.why_removed && <p className="text-[10px] text-[#66757A] mt-1">{item.why_removed}</p>}
            {item.old_status && <p className="text-[10px] mt-1">
              <span className="text-[#66757A]">{item.old_status}</span>
              <ArrowRight className="w-3 h-3 inline mx-1 text-[#006B68]" />
              <span className="font-bold text-[#0A4D46]">{item.new_status}</span>
            </p>}
            {item.stage && <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/60 text-[#66757A]">{item.stage}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function SimulatorPage() {
  const { activeBusiness } = useBusiness();
  const { showError } = useNotification();

  const [currentProfile, setCurrentProfile] = useState(null);
  const [proposedChanges, setProposedChanges] = useState({});
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);

  const loadProfile = async () => {
    if (!activeBusiness?.id) return;
    setProfileLoading(true);
    try {
      const data = await simulatorService.getSimulatableFields(activeBusiness.id);
      setCurrentProfile(data);
    } catch (err) {
      showError(err.message || 'Failed to load business profile');
    } finally {
      setProfileLoading(false);
    }
  };

  useEffect(() => {
    setResult(null);
    setProposedChanges({});
    loadProfile();
  }, [activeBusiness?.id]);

  const handleFieldChange = (key, value) => {
    setProposedChanges(prev => ({ ...prev, [key]: value }));
  };

  const removeChange = (key) => {
    setProposedChanges(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const runSimulation = async () => {
    if (Object.keys(proposedChanges).length === 0) {
      showError('Add at least one change to simulate');
      return;
    }
    setLoading(true);
    try {
      const res = await simulatorService.runSimulation(activeBusiness.id, proposedChanges);
      setResult(res);
    } catch (err) {
      showError(err.message || 'Simulation failed');
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setProposedChanges({});
    setResult(null);
  };

  if (!activeBusiness) {
    return (
      <Card>
        <CardContent className="p-12 text-center">
          <Play className="w-12 h-12 text-[#006B68] mx-auto mb-3 opacity-40" />
          <p className="text-sm font-semibold text-[#172126]">Select a business to run a change simulation</p>
        </CardContent>
      </Card>
    );
  }

  const changedKeys = Object.keys(proposedChanges);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="p-5 rounded-xl bg-white border border-[#E2E8E7] shadow-xs space-y-2">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-[#172126]">Business Change Simulator</h1>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">PREVIEW ONLY</span>
            </div>
            <p className="text-sm text-[#66757A] mt-1">
              Simulate business changes for <span className="font-semibold text-[#006B68]">{activeBusiness.name}</span> and see the compliance impact.
            </p>
          </div>
          {result && (
            <Button variant="outline" size="sm" icon={RefreshCw} onClick={reset}>
              Reset
            </Button>
          )}
        </div>
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2.5 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-800">
            <strong>Simulation Only:</strong> No changes are made to your real business profile or compliance records.
            This is a preview of what the compliance impact would be if you made these changes.
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-5 gap-6">
        {/* Left: Change Builder */}
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Proposed Changes</span>
                {changedKeys.length > 0 && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-bold">
                    {changedKeys.length} field{changedKeys.length !== 1 ? 's' : ''}
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {FIELD_CONFIGS.map(field => {
                const current = currentProfile?.current_profile?.[field.key];
                const proposed = proposedChanges[field.key];
                const changed = proposed !== undefined && proposed !== current;

                return (
                  <div key={field.key} className={`rounded-lg p-3 border transition-all ${changed ? 'border-[#006B68] bg-[#F0F7F6]' : 'border-[#E2E8E7] bg-[#FAFAFA]'}`}>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <p className="text-xs font-semibold text-[#172126]">{field.label}</p>
                        <p className="text-[10px] text-[#66757A]">{field.hint}</p>
                      </div>
                      {proposed !== undefined && (
                        <button onClick={() => removeChange(field.key)} className="text-[#66757A] hover:text-red-500 shrink-0">
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {current !== undefined && current !== null && (
                      <p className="text-[10px] text-[#66757A] mb-1.5">
                        Current: <span className="font-semibold text-[#172126]">{String(current)}</span>
                      </p>
                    )}

                    {field.type === 'boolean' ? (
                      <div className="flex gap-2">
                        {[true, false].map(val => (
                          <button
                            key={String(val)}
                            onClick={() => handleFieldChange(field.key, val)}
                            className={`text-xs px-3 py-1.5 rounded-lg border font-medium transition-colors flex-1 ${
                              proposed === val
                                ? 'bg-[#0A4D46] text-white border-[#0A4D46]'
                                : 'bg-white text-[#334144] border-[#E2E8E7] hover:border-[#006B68]'
                            }`}
                          >
                            {val ? 'Yes' : 'No'}
                          </button>
                        ))}
                      </div>
                    ) : field.type === 'select' ? (
                      <select
                        value={proposed ?? ''}
                        onChange={e => handleFieldChange(field.key, e.target.value || undefined)}
                        className="w-full text-xs px-3 py-1.5 rounded-lg border border-[#E2E8E7] bg-white focus:outline-none focus:border-[#006B68]"
                      >
                        <option value="">— No change —</option>
                        {field.options.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : (
                      <input
                        type={field.type}
                        value={proposed ?? ''}
                        placeholder={field.placeholder}
                        onChange={e => {
                          const v = field.type === 'number' ? (e.target.value ? Number(e.target.value) : undefined) : e.target.value;
                          if (v !== undefined && v !== '') handleFieldChange(field.key, v);
                          else removeChange(field.key);
                        }}
                        className="w-full text-xs px-3 py-1.5 rounded-lg border border-[#E2E8E7] bg-white focus:outline-none focus:border-[#006B68]"
                      />
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Button
            className="w-full"
            icon={Play}
            onClick={runSimulation}
            loading={loading}
            disabled={changedKeys.length === 0}
          >
            Run Simulation ({changedKeys.length} change{changedKeys.length !== 1 ? 's' : ''})
          </Button>
        </div>

        {/* Right: Results */}
        <div className="lg:col-span-3 space-y-4">
          {!result && !loading && (
            <div className="rounded-xl border-2 border-dashed border-[#E2E8E7] p-12 text-center">
              <Play className="w-10 h-10 text-[#006B68] mx-auto mb-3 opacity-40" />
              <p className="text-sm font-semibold text-[#172126]">Configure changes on the left, then run the simulation</p>
              <p className="text-xs text-[#66757A] mt-1">The impact on your compliance requirements will appear here.</p>
            </div>
          )}

          {loading && (
            <div className="space-y-3">
              {[1,2,3].map(i => <div key={i} className="h-24 rounded-xl bg-gray-100 animate-pulse" />)}
            </div>
          )}

          {result && (
            <>
              {/* Impact Summary Banner */}
              <div className={`rounded-xl border p-4 ${
                result.impact_summary.net_change > 0
                  ? 'bg-red-50 border-red-200'
                  : result.impact_summary.net_change < 0
                  ? 'bg-green-50 border-green-200'
                  : 'bg-gray-50 border-gray-200'
              }`}>
                <h2 className="text-sm font-bold text-[#172126] mb-3">Simulation Impact Summary</h2>
                <div className="grid grid-cols-3 gap-3 text-center">
                  {[
                    { label: 'New Required', value: result.impact_summary.new_required, color: 'text-red-600' },
                    { label: 'Removed', value: result.impact_summary.removed, color: 'text-green-600' },
                    { label: 'Status Changed', value: result.impact_summary.status_changed, color: 'text-blue-600' },
                  ].map(s => (
                    <div key={s.label}>
                      <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                      <p className="text-[10px] text-[#66757A]">{s.label}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 pt-3 border-t border-current/10">
                  <p className="text-xs text-[#66757A]">
                    Current approvals: <strong className="text-[#172126]">{result.current_approval_count}</strong>
                    <ArrowRight className="w-3 h-3 inline mx-1" />
                    Simulated: <strong className="text-[#172126]">{result.simulated_approval_count}</strong>
                  </p>
                </div>
              </div>

              {/* Changes applied */}
              {result.simulation_changes?.length > 0 && (
                <div className="rounded-xl bg-purple-50 border border-purple-200 p-4">
                  <p className="text-xs font-bold text-purple-800 mb-2">Simulated Changes Applied</p>
                  {result.simulation_changes.map((c, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs text-purple-700 py-1">
                      <span className="font-mono bg-purple-100 px-1 rounded">{c.field}</span>
                      <span className="text-purple-400">{String(c.from)}</span>
                      <ArrowRight className="w-3 h-3" />
                      <span className="font-bold">{String(c.to)}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Diff sections */}
              <DiffSection
                title="New Approvals Required"
                items={result.diff.new_approvals}
                icon="➕"
                emptyMsg="No new approvals would be added by this change."
                color={{ bg: 'bg-red-50 border-red-200', empty: 'bg-gray-50 border-gray-200', title: 'text-red-700', badge: 'bg-red-100 text-red-700', item: 'bg-white/80' }}
              />
              <DiffSection
                title="Approvals Removed"
                items={result.diff.removed_approvals}
                icon="➖"
                emptyMsg="No existing approvals would be removed."
                color={{ bg: 'bg-green-50 border-green-200', empty: 'bg-gray-50 border-gray-200', title: 'text-green-700', badge: 'bg-green-100 text-green-700', item: 'bg-white/80' }}
              />
              <DiffSection
                title="Status Changed"
                items={result.diff.changed_approvals}
                icon="🔄"
                emptyMsg="No approval status changes."
                color={{ bg: 'bg-blue-50 border-blue-200', empty: 'bg-gray-50 border-gray-200', title: 'text-blue-700', badge: 'bg-blue-100 text-blue-700', item: 'bg-white/80' }}
              />

              <div className="rounded-xl bg-[#F8FAF9] border border-[#E2E8E7] p-4">
                <p className="text-xs text-[#66757A] leading-relaxed">{result.disclaimer}</p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
