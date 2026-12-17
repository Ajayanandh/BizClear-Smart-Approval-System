import React, { useState, useEffect, useRef } from 'react';
import { useBusiness } from '../../context/BusinessContext';
import { useNotification } from '../../context/NotificationContext';
import { riskRadarService } from '../../services/riskRadarService';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import {
  AlertTriangle, Shield, RefreshCw, CheckCircle2, Clock,
  ChevronDown, ChevronUp, ExternalLink, BarChart3, Zap,
} from 'lucide-react';

const SEVERITY_CONFIG = {
  CRITICAL: {
    bg: 'bg-red-50 border-red-200',
    badge: 'bg-red-100 text-red-800 border border-red-200',
    icon: '🔴',
    order: 0,
  },
  HIGH: {
    bg: 'bg-orange-50 border-orange-200',
    badge: 'bg-orange-100 text-orange-800 border border-orange-200',
    icon: '🟠',
    order: 1,
  },
  MEDIUM: {
    bg: 'bg-yellow-50 border-yellow-200',
    badge: 'bg-yellow-100 text-yellow-800 border border-yellow-200',
    icon: '🟡',
    order: 2,
  },
  LOW: {
    bg: 'bg-sky-50 border-sky-200',
    badge: 'bg-sky-100 text-sky-800 border border-sky-200',
    icon: '🔵',
    order: 3,
  },
};

const RISK_TYPE_LABELS = {
  MISSING_APPROVAL: 'Missing Approval',
  BLOCKED_DEPENDENCY: 'Blocked by Dependency',
  OVERDUE_DUE: 'Overdue Payment',
  REGULATORY_CHANGE_IMPACT: 'Regulatory Change',
  EXPIRING_SOON: 'Expiring Soon',
  MISSING_DOCUMENT: 'Missing Document',
};

const STATUS_STYLES = {
  OPEN: 'bg-red-50 text-red-700 border border-red-200',
  ACKNOWLEDGED: 'bg-yellow-50 text-yellow-700 border border-yellow-200',
  RESOLVED: 'bg-green-50 text-green-700 border border-green-200',
};

function RiskCard({ risk, onAcknowledge, onResolve, actioning }) {
  const [expanded, setExpanded] = useState(false);
  const [note, setNote] = useState('');
  const cfg = SEVERITY_CONFIG[risk.severity] || SEVERITY_CONFIG.MEDIUM;

  return (
    <div className={`rounded-xl border p-4 transition-all ${cfg.bg}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <span className="text-lg shrink-0 mt-0.5">{cfg.icon}</span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${cfg.badge}`}>
                {risk.severity}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/70 text-[#334144] border border-current/10 font-medium">
                {RISK_TYPE_LABELS[risk.risk_type] || risk.risk_type}
              </span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${STATUS_STYLES[risk.status] || ''}`}>
                {risk.status}
              </span>
            </div>
            <h3 className="text-sm font-bold text-[#172126] leading-snug">{risk.title}</h3>
          </div>
        </div>
        <button
          onClick={() => setExpanded(e => !e)}
          className="p-1.5 rounded-lg hover:bg-white/60 text-[#66757A] shrink-0"
        >
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-4 pt-4 border-t border-current/10 space-y-3">
          <div>
            <p className="text-xs font-semibold text-[#172126] mb-1">Why This Risk</p>
            <p className="text-xs text-[#334144] leading-relaxed">{risk.reason}</p>
          </div>

          {risk.required_action && (
            <div className="rounded-lg bg-white/80 border border-current/10 p-3">
              <p className="text-xs font-bold text-[#172126] flex items-center gap-1 mb-1">
                <Zap className="w-3 h-3 text-[#006B68]" /> Required Action
              </p>
              <p className="text-xs text-[#334144]">{risk.required_action}</p>
            </div>
          )}

          {risk.evidence && (
            <div className="text-xs text-[#66757A]">
              {typeof risk.evidence === 'object' && risk.evidence.source_url && (
                <a href={risk.evidence.source_url} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#006B68] hover:underline">
                  <ExternalLink className="w-3 h-3" /> View Source
                </a>
              )}
              {typeof risk.evidence === 'object' && risk.evidence.data_label && (
                <span className="ml-2 font-mono bg-gray-100 px-1 rounded">{risk.evidence.data_label}</span>
              )}
            </div>
          )}

          {risk.status !== 'RESOLVED' && (
            <div className="space-y-2 pt-1">
              <textarea
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="Optional note..."
                rows={2}
                className="w-full text-xs px-3 py-2 rounded-lg border border-[#E2E8E7] bg-white resize-none focus:outline-none focus:border-[#006B68]"
              />
              <div className="flex gap-2">
                {risk.status === 'OPEN' && (
                  <Button
                    size="sm"
                    variant="outline"
                    icon={Clock}
                    loading={actioning === risk.id + '_ack'}
                    onClick={() => onAcknowledge(risk.id, note)}
                  >
                    Acknowledge
                  </Button>
                )}
                <Button
                  size="sm"
                  icon={CheckCircle2}
                  loading={actioning === risk.id + '_res'}
                  onClick={() => onResolve(risk.id, note)}
                >
                  Mark Resolved
                </Button>
              </div>
            </div>
          )}

          {risk.status === 'RESOLVED' && risk.resolution_note && (
            <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-xs text-green-800">
              <strong>Resolution:</strong> {risk.resolution_note}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function RiskRadarPage() {
  const { activeBusiness } = useBusiness();
  const { showError, showSuccess } = useNotification();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actioning, setActioning] = useState(null);
  const [severityFilter, setSeverityFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showResolved, setShowResolved] = useState(false);

  const load = async (refresh = true) => {
    if (!activeBusiness?.id) return;
    setLoading(true);
    try {
      const result = await riskRadarService.getRisks(activeBusiness.id, refresh);
      setData(result);
    } catch (err) {
      showError(err.message || 'Failed to load risk radar');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(true); }, [activeBusiness?.id]);

  const handleAcknowledge = async (riskId, note) => {
    setActioning(`${riskId}_ack`);
    try {
      await riskRadarService.acknowledgeRisk(activeBusiness.id, riskId, note);
      showSuccess('Risk acknowledged');
      await load(false);
    } catch (err) {
      showError(err.message || 'Failed to acknowledge risk');
    } finally {
      setActioning(null);
    }
  };

  const handleResolve = async (riskId, note) => {
    setActioning(`${riskId}_res`);
    try {
      await riskRadarService.resolveRisk(activeBusiness.id, riskId, note || 'Resolved by user.');
      showSuccess('Risk marked as resolved');
      await load(false);
    } catch (err) {
      showError(err.message || 'Failed to resolve risk');
    } finally {
      setActioning(null);
    }
  };

  if (!activeBusiness) {
    return (
      <Card>
        <CardContent className="p-12 text-center">
          <Shield className="w-12 h-12 text-[#006B68] mx-auto mb-3 opacity-40" />
          <p className="text-sm font-semibold text-[#172126]">Select a business to view its Risk Radar</p>
        </CardContent>
      </Card>
    );
  }

  const risks = data?.risks || [];
  const filtered = risks.filter(r => {
    if (!showResolved && r.status === 'RESOLVED') return false;
    if (severityFilter && r.severity !== severityFilter) return false;
    if (typeFilter && r.risk_type !== typeFilter) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const sa = SEVERITY_CONFIG[a.severity]?.order ?? 4;
    const sb = SEVERITY_CONFIG[b.severity]?.order ?? 4;
    return sa - sb;
  });

  const counts = data?.severity_counts || {};
  const openRisks = risks.filter(r => r.status !== 'RESOLVED');

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 p-5 rounded-xl bg-white border border-[#E2E8E7] shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-[#172126]">Compliance Risk Radar</h1>
            {openRisks.length > 0 && (
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
                {openRisks.length} Active
              </span>
            )}
          </div>
          <p className="text-sm text-[#66757A]">
            {activeBusiness.name} — automated compliance risk detection and tracking
          </p>
        </div>
        <Button variant="outline" size="sm" icon={RefreshCw} onClick={() => load(true)} loading={loading}>
          Re-analyze
        </Button>
      </div>

      {/* Severity Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { key: 'CRITICAL', label: 'Critical', icon: '🔴', textColor: 'text-red-600' },
          { key: 'HIGH', label: 'High', icon: '🟠', textColor: 'text-orange-600' },
          { key: 'MEDIUM', label: 'Medium', icon: '🟡', textColor: 'text-yellow-600' },
          { key: 'LOW', label: 'Low', icon: '🔵', textColor: 'text-sky-600' },
        ].map(s => (
          <button
            key={s.key}
            onClick={() => setSeverityFilter(f => f === s.key ? '' : s.key)}
            className={`rounded-xl border p-4 text-center transition-all shadow-xs hover:shadow-md cursor-pointer ${
              severityFilter === s.key ? 'ring-2 ring-[#006B68] bg-[#F0F7F6]' : 'bg-white border-[#E2E8E7]'
            }`}
          >
            <p className="text-xl mb-1">{s.icon}</p>
            <p className={`text-2xl font-bold ${s.textColor}`}>{counts[s.key] || 0}</p>
            <p className="text-xs text-[#66757A] mt-0.5">{s.label}</p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        <select
          value={typeFilter}
          onChange={e => setTypeFilter(e.target.value)}
          className="text-xs border border-[#E2E8E7] rounded-lg px-3 py-1.5 text-[#172126] bg-white focus:outline-none focus:border-[#006B68]"
        >
          <option value="">All Risk Types</option>
          {Object.entries(RISK_TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-[#66757A] cursor-pointer">
          <input
            type="checkbox"
            checked={showResolved}
            onChange={e => setShowResolved(e.target.checked)}
            className="rounded"
          />
          Show resolved
        </label>
        <p className="text-xs text-[#66757A] ml-auto">
          Showing {sorted.length} of {risks.length} risks
        </p>
      </div>

      {/* Risk list */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <div key={i} className="h-20 rounded-xl bg-gray-100 animate-pulse" />)}
        </div>
      ) : sorted.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <Shield className="w-12 h-12 text-green-500 mx-auto mb-3 opacity-60" />
            <p className="text-sm font-semibold text-[#172126]">
              {risks.length === 0 ? 'No compliance risks detected' : 'No risks match the current filter'}
            </p>
            <p className="text-xs text-[#66757A] mt-1">
              The Risk Radar analyzes your approvals, applications, dues, and regulatory changes automatically.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {sorted.map(risk => (
            <RiskCard
              key={risk.id}
              risk={risk}
              onAcknowledge={handleAcknowledge}
              onResolve={handleResolve}
              actioning={actioning}
            />
          ))}
        </div>
      )}

      {data?.last_analyzed && (
        <p className="text-xs text-[#66757A] text-center">
          Last analyzed: {new Date(data.last_analyzed).toLocaleString()}
        </p>
      )}
    </div>
  );
}
