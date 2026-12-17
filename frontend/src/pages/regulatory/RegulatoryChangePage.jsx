import React, { useState, useEffect } from 'react';
import { useBusiness } from '../../context/BusinessContext';
import { useNotification } from '../../context/NotificationContext';
import { regulatoryChangeService } from '../../services/regulatoryChangeService';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import {
  FileText, AlertTriangle, RefreshCw, ExternalLink, Building2,
  Calendar, Shield, ChevronDown, ChevronUp, Globe, Filter,
} from 'lucide-react';

const SEVERITY_STYLES = {
  CRITICAL: { bg: 'bg-red-50 border-red-200', badge: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
  HIGH:     { bg: 'bg-orange-50 border-orange-200', badge: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500' },
  MEDIUM:   { bg: 'bg-yellow-50 border-yellow-200', badge: 'bg-yellow-100 text-yellow-700', dot: 'bg-yellow-500' },
  LOW:      { bg: 'bg-blue-50 border-blue-200', badge: 'bg-blue-100 text-blue-700', dot: 'bg-blue-400' },
};

const CHANGE_TYPE_ICONS = {
  'Amendment': '📋',
  'Fee Revision': '💰',
  'New Notification': '🔔',
  'Procedure Change': '⚙️',
  'Deadline Change': '📅',
};

function ChangeCard({ change, isAffected }) {
  const [expanded, setExpanded] = useState(false);
  const sty = SEVERITY_STYLES[change.severity] || SEVERITY_STYLES.MEDIUM;

  return (
    <div className={`rounded-xl border p-4 transition-all ${sty.bg} ${isAffected ? 'ring-2 ring-[#006B68]/30' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <span className="text-xl shrink-0 mt-0.5">{CHANGE_TYPE_ICONS[change.change_type] || '📄'}</span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${sty.badge}`}>
                {change.severity}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#E6F2F2] text-[#006B68] font-semibold">
                {change.change_type}
              </span>
              {isAffected && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#0A4D46] text-white font-bold">
                  AFFECTS YOU
                </span>
              )}
              {change.data_label && change.data_label.includes('TEST_SEED') && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 font-semibold border border-gray-200">
                  {change.data_label}
                </span>
              )}
            </div>
            <h3 className="text-sm font-bold text-[#172126] leading-snug">{change.title}</h3>
            <p className="text-xs text-[#66757A] mt-1 flex items-center gap-1">
              <Building2 className="w-3 h-3 shrink-0" />
              {change.authority} · {change.jurisdiction}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {change.effective_date && (
            <div className="text-right hidden sm:block">
              <p className="text-[10px] text-[#66757A]">Effective</p>
              <p className="text-xs font-semibold text-[#172126]">{change.effective_date}</p>
            </div>
          )}
          <button
            onClick={() => setExpanded(e => !e)}
            className="p-1.5 rounded-lg hover:bg-white/60 text-[#66757A] hover:text-[#172126] transition-colors"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-4 pt-4 border-t border-current/10 space-y-3">
          <div>
            <p className="text-xs font-semibold text-[#172126] mb-1">What Changed</p>
            <p className="text-xs text-[#334144] leading-relaxed">{change.description}</p>
          </div>

          {change.required_action && (
            <div className="rounded-lg bg-white/70 border border-current/10 p-3">
              <p className="text-xs font-bold text-[#172126] mb-1">⚡ Required Action</p>
              <p className="text-xs text-[#334144]">{change.required_action}</p>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            {change.affected_sectors?.length > 0 && (
              <div>
                <p className="font-semibold text-[#66757A] mb-1">Affected Sectors</p>
                <div className="flex flex-wrap gap-1">
                  {change.affected_sectors.map((s, i) => (
                    <span key={i} className="px-2 py-0.5 bg-white/80 rounded-md border border-current/10 text-[#334144]">{s}</span>
                  ))}
                </div>
              </div>
            )}
            {change.affected_approvals?.length > 0 && (
              <div>
                <p className="font-semibold text-[#66757A] mb-1">Affected Approvals</p>
                <div className="flex flex-wrap gap-1">
                  {change.affected_approvals.map((a, i) => (
                    <span key={i} className="px-2 py-0.5 bg-white/80 rounded-md border border-current/10 text-[#334144]">{a}</span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {change.notification_number && (
            <p className="text-[10px] text-[#66757A]">Reference: {change.notification_number}</p>
          )}

          <div className="flex items-center gap-2 pt-1">
            {change.evidence_url && (
              <a
                href={change.evidence_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-[#006B68] hover:underline flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" /> View Official Source
              </a>
            )}
            {change.source_url && change.source_url !== change.evidence_url && (
              <a
                href={change.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-[#66757A] hover:underline flex items-center gap-1"
              >
                <Globe className="w-3 h-3" /> {change.source_name} Portal
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function RegulatoryChangePage() {
  const { activeBusiness } = useBusiness();
  const { showError } = useNotification();

  const [allChanges, setAllChanges] = useState([]);
  const [impactedChanges, setImpactedChanges] = useState([]);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('affected'); // 'affected' | 'all'
  const [severityFilter, setSeverityFilter] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [all, impact] = await Promise.all([
        regulatoryChangeService.listChanges({ activeOnly: true }),
        activeBusiness?.id
          ? regulatoryChangeService.getImpactForBusiness(activeBusiness.id)
          : Promise.resolve({ changes: [] }),
      ]);
      setAllChanges(all.changes || []);
      setImpactedChanges(impact.changes || []);
    } catch (err) {
      showError(err.message || 'Failed to load regulatory changes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [activeBusiness?.id]);

  const affectedIds = new Set(impactedChanges.map(c => c.id));

  const displayChanges = tab === 'affected' ? impactedChanges : allChanges;
  const filtered = severityFilter
    ? displayChanges.filter(c => c.severity === severityFilter)
    : displayChanges;

  const criticalCount = (tab === 'affected' ? impactedChanges : allChanges).filter(c => c.severity === 'CRITICAL').length;
  const highCount = (tab === 'affected' ? impactedChanges : allChanges).filter(c => c.severity === 'HIGH').length;

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 p-5 rounded-xl bg-white border border-[#E2E8E7] shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-[#172126]">Regulatory Change Intelligence</h1>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#0A4D46] text-white">LIVE TRACKING</span>
          </div>
          <p className="text-sm text-[#66757A]">
            {activeBusiness
              ? <>Monitoring regulatory changes for <span className="font-semibold text-[#006B68]">{activeBusiness.name}</span></>
              : 'Select a business to see your regulatory impact analysis'
            }
          </p>
          {(criticalCount > 0 || highCount > 0) && (
            <div className="flex items-center gap-2 mt-2">
              {criticalCount > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                  {criticalCount} CRITICAL
                </span>
              )}
              {highCount > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">
                  {highCount} HIGH
                </span>
              )}
            </div>
          )}
        </div>
        <Button variant="outline" size="sm" icon={RefreshCw} onClick={load} loading={loading}>
          Refresh
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Affecting You', value: impactedChanges.length, color: 'text-[#0A4D46]' },
          { label: 'Total Tracked', value: allChanges.length, color: 'text-[#172126]' },
          { label: 'Critical / High', value: allChanges.filter(c => ['CRITICAL','HIGH'].includes(c.severity)).length, color: 'text-red-600' },
          { label: 'Your Industry', value: activeBusiness?.industry || '—', color: 'text-[#006B68]', isText: true },
        ].map((stat, i) => (
          <div key={i} className="bg-white rounded-xl border border-[#E2E8E7] p-4 shadow-xs text-center">
            <p className={`text-2xl font-bold ${stat.color}`}>{stat.isText ? '' : stat.value}</p>
            {stat.isText && <p className="text-sm font-semibold text-[#006B68] truncate">{stat.value}</p>}
            <p className="text-xs text-[#66757A] mt-1">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Tabs + Filters */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex gap-1 p-1 bg-[#F0F4F4] rounded-xl">
          {[
            { key: 'affected', label: `Affects You (${impactedChanges.length})` },
            { key: 'all', label: `All Changes (${allChanges.length})` },
          ].map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.key ? 'bg-[#0A4D46] text-white shadow-xs' : 'text-[#66757A] hover:text-[#172126]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-[#66757A]" />
          <select
            value={severityFilter}
            onChange={e => setSeverityFilter(e.target.value)}
            className="text-xs border border-[#E2E8E7] rounded-lg px-3 py-1.5 text-[#172126] bg-white focus:outline-none focus:border-[#006B68]"
          >
            <option value="">All Severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>
      </div>

      {/* Changes list */}
      {loading ? (
        <div className="space-y-3">
          {[1,2,3].map(i => (
            <div key={i} className="h-24 rounded-xl bg-gray-100 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <Shield className="w-12 h-12 text-[#006B68] mx-auto mb-3 opacity-40" />
            <p className="text-sm font-semibold text-[#172126]">
              {tab === 'affected' && !activeBusiness
                ? 'Select a business to see regulatory changes that affect you'
                : tab === 'affected'
                ? 'No tracked regulatory changes currently affect your business profile'
                : 'No regulatory changes found'}
            </p>
            <p className="text-xs text-[#66757A] mt-1">
              Changes are tracked from official regulatory sources and labeled with data quality.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(change => (
            <ChangeCard key={change.id} change={change} isAffected={affectedIds.has(change.id)} />
          ))}
        </div>
      )}

      {/* Data quality notice */}
      <div className="rounded-xl border border-[#E2E8E7] bg-[#F8FAF9] p-4">
        <p className="text-xs text-[#66757A] leading-relaxed">
          <strong className="text-[#172126]">Data Quality Notice:</strong> Changes labeled{' '}
          <span className="font-mono bg-gray-100 px-1 rounded text-gray-600">[TEST_SEED]</span>{' '}
          are demonstration data for illustrative purposes. Verified regulatory changes will be labeled{' '}
          <span className="font-mono bg-green-50 px-1 rounded text-green-700">VERIFIED</span>.
          Always confirm regulatory changes with the responsible statutory authority before acting.
        </p>
      </div>
    </div>
  );
}
