import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useBusiness } from '../../context/BusinessContext';
import { useNotification } from '../../context/NotificationContext';
import { dependencyGraphService } from '../../services/dependencyGraphService';
import { Card, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { RefreshCw, X, ExternalLink, ChevronRight, GitBranch } from 'lucide-react';

const NODE_STATUS_STYLES = {
  APPROVED:    { bg: '#d1fae5', border: '#059669', text: '#065f46', dot: '#059669', label: 'APPROVED' },
  SUBMITTED:   { bg: '#ede9fe', border: '#7c3aed', text: '#4c1d95', dot: '#7c3aed', label: 'SUBMITTED' },
  IN_PROGRESS: { bg: '#dbeafe', border: '#2563eb', text: '#1e3a8a', dot: '#2563eb', label: 'IN PROGRESS' },
  READY:       { bg: '#fef3c7', border: '#d97706', text: '#78350f', dot: '#d97706', label: 'READY' },
  BLOCKED:     { bg: '#fee2e2', border: '#dc2626', text: '#7f1d1d', dot: '#dc2626', label: 'BLOCKED' },
  NOT_STARTED: { bg: '#f3f4f6', border: '#9ca3af', text: '#374151', dot: '#9ca3af', label: 'NOT STARTED' },
};

const STAGE_COLORS = {
  'Pre-Establishment': '#0A4D46',
  'Land & Construction': '#006B68',
  'Pre-Operation': '#0284c7',
  'Operation': '#7c3aed',
  'Ongoing Compliance / Renewal': '#b45309',
};

const NODE_W = 180;
const NODE_H = 72;
const COL_GAP = 220;
const ROW_GAP = 90;
const PADDING = 30;

function NodeDetailPanel({ node, onClose }) {
  if (!node) return null;
  const sty = NODE_STATUS_STYLES[node.node_status] || NODE_STATUS_STYLES.NOT_STARTED;

  return (
    <div className="fixed right-0 top-0 h-full w-80 bg-white border-l border-[#E2E8E7] shadow-2xl z-50 overflow-y-auto">
      <div className="p-4 border-b border-[#E2E8E7] flex items-start justify-between gap-2 sticky top-0 bg-white">
        <div>
          <h3 className="text-sm font-bold text-[#172126] leading-snug">{node.approval_name}</h3>
          <p className="text-xs text-[#66757A] mt-0.5">{node.authority}</p>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-[#66757A] shrink-0">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Status */}
        <div className="flex items-center gap-2">
          <span
            className="text-xs font-bold px-2.5 py-1 rounded-full"
            style={{ background: sty.bg, color: sty.text, border: `1px solid ${sty.border}` }}
          >
            {sty.label}
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-[#E6F2F2] text-[#006B68] font-medium">
            {node.approval_status}
          </span>
        </div>

        {/* Stage + Category */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <p className="text-[10px] text-[#66757A] font-semibold uppercase mb-0.5">Stage</p>
            <p className="font-medium text-[#172126]">{node.stage}</p>
          </div>
          <div>
            <p className="text-[10px] text-[#66757A] font-semibold uppercase mb-0.5">Category</p>
            <p className="font-medium text-[#172126]">{node.category}</p>
          </div>
          <div>
            <p className="text-[10px] text-[#66757A] font-semibold uppercase mb-0.5">Timeline</p>
            <p className="font-medium text-[#172126]">{node.timeline || '—'}</p>
          </div>
          <div>
            <p className="text-[10px] text-[#66757A] font-semibold uppercase mb-0.5">Fees</p>
            <p className="font-medium text-[#172126]">{node.fees || '—'}</p>
          </div>
        </div>

        {/* Current workflow status */}
        <div>
          <p className="text-[10px] text-[#66757A] font-semibold uppercase mb-1">Application Status</p>
          <p className="text-xs font-semibold text-[#172126]">{node.workflow_status || 'Not Started'}</p>
        </div>

        {/* Dependencies */}
        {node.dependencies?.length > 0 && (
          <div>
            <p className="text-[10px] text-[#66757A] font-semibold uppercase mb-1">Prerequisites Required</p>
            <div className="space-y-1">
              {node.dependencies.map((dep, i) => (
                <div key={i} className="flex items-center gap-1.5 text-xs">
                  <ChevronRight className="w-3 h-3 text-[#006B68]" />
                  <span className="text-[#334144]">{dep}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Documents */}
        {node.documents_required?.length > 0 && (
          <div>
            <p className="text-[10px] text-[#66757A] font-semibold uppercase mb-1">Documents Required ({node.documents_required.length})</p>
            <div className="space-y-1">
              {node.documents_required.slice(0, 6).map((doc, i) => (
                <p key={i} className="text-xs text-[#334144] flex items-start gap-1">
                  <span className="text-[#006B68] shrink-0">•</span> {doc}
                </p>
              ))}
              {node.documents_required.length > 6 && (
                <p className="text-[10px] text-[#66757A]">+{node.documents_required.length - 6} more</p>
              )}
            </div>
          </div>
        )}

        {/* Reason */}
        {node.reason && (
          <div>
            <p className="text-[10px] text-[#66757A] font-semibold uppercase mb-1">Why Required</p>
            <p className="text-xs text-[#334144] leading-relaxed">{node.reason}</p>
          </div>
        )}

        {/* Next Action */}
        <div className="rounded-lg bg-[#F0F7F6] border border-[#006B68]/20 p-3">
          <p className="text-xs font-bold text-[#0A4D46] mb-1">Next Action</p>
          {node.node_status === 'BLOCKED' ? (
            <p className="text-xs text-[#334144]">
              Complete prerequisites first: {node.dependencies?.join(', ')}
            </p>
          ) : node.node_status === 'APPROVED' ? (
            <p className="text-xs text-green-700">✅ Approval granted. Ensure timely renewal before validity expires.</p>
          ) : node.node_status === 'SUBMITTED' ? (
            <p className="text-xs text-purple-700">⏳ Application submitted and under review. Track status at the authority portal.</p>
          ) : node.node_status === 'IN_PROGRESS' ? (
            <p className="text-xs text-blue-700">📝 Application in progress. Complete and submit via the authority portal.</p>
          ) : (
            <p className="text-xs text-[#334144]">
              Start application at{' '}
              {node.application_url ? (
                <a href={node.application_url} target="_blank" rel="noopener noreferrer"
                  className="text-[#006B68] hover:underline">
                  {node.authority} Portal
                </a>
              ) : node.authority}
            </p>
          )}
        </div>

        {/* Links */}
        <div className="flex flex-col gap-2">
          {node.application_url && (
            <a href={node.application_url} target="_blank" rel="noopener noreferrer"
              className="text-xs text-[#006B68] hover:underline flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> Apply at Authority Portal
            </a>
          )}
          {node.source_url && (
            <a href={node.source_url} target="_blank" rel="noopener noreferrer"
              className="text-xs text-[#66757A] hover:underline flex items-center gap-1">
              <ExternalLink className="w-3 h-3" /> Regulatory Source
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

export function DependencyGraphPage() {
  const { activeBusiness } = useBusiness();
  const { showError } = useNotification();

  const [graphData, setGraphData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedNode, setSelectedNode] = useState(null);
  const svgRef = useRef(null);

  const load = useCallback(async () => {
    if (!activeBusiness?.id) return;
    setLoading(true);
    setSelectedNode(null);
    try {
      const data = await dependencyGraphService.getGraph(activeBusiness.id);
      setGraphData(data);
    } catch (err) {
      showError(err.message || 'Failed to load dependency graph');
    } finally {
      setLoading(false);
    }
  }, [activeBusiness?.id]);

  useEffect(() => { load(); }, [load]);

  // Compute SVG layout from graph data
  const layout = React.useMemo(() => {
    if (!graphData?.nodes?.length) return null;
    const nodes = graphData.nodes;
    const edges = graphData.edges || [];

    // Assign (x, y) positions
    const colCount = {};
    const positioned = nodes.map(n => {
      const col = n.col ?? 0;
      const row = colCount[col] ?? 0;
      colCount[col] = row + 1;
      return {
        ...n,
        x: PADDING + col * COL_GAP,
        y: PADDING + row * ROW_GAP,
      };
    });

    const maxX = Math.max(...positioned.map(n => n.x)) + NODE_W + PADDING;
    const maxY = Math.max(...positioned.map(n => n.y)) + NODE_H + PADDING;

    const nodeById = Object.fromEntries(positioned.map(n => [n.id, n]));

    return { nodes: positioned, edges, svgWidth: Math.max(maxX, 600), svgHeight: Math.max(maxY, 300), nodeById };
  }, [graphData]);

  if (!activeBusiness) {
    return (
      <Card>
        <CardContent className="p-12 text-center">
          <GitBranch className="w-12 h-12 text-[#006B68] mx-auto mb-3 opacity-40" />
          <p className="text-sm font-semibold text-[#172126]">Select a business to view the approval dependency graph</p>
        </CardContent>
      </Card>
    );
  }

  const statusCounts = graphData?.summary?.status_counts || {};

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 p-5 rounded-xl bg-white border border-[#E2E8E7] shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-[#172126]">Approval Dependency Intelligence</h1>
            {graphData?.summary?.has_blockers && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
                BLOCKERS DETECTED
              </span>
            )}
          </div>
          <p className="text-sm text-[#66757A]">
            {activeBusiness.name} — click any approval node to see details, requirements, and next actions
          </p>
        </div>
        <Button variant="outline" size="sm" icon={RefreshCw} onClick={load} loading={loading}>
          Refresh
        </Button>
      </div>

      {/* Legend + Status Counts */}
      <div className="bg-white rounded-xl border border-[#E2E8E7] p-4 shadow-xs">
        <div className="flex flex-wrap gap-3 items-center">
          {Object.entries(NODE_STATUS_STYLES).map(([status, sty]) => (
            <div key={status} className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-full" style={{ background: sty.dot }} />
              <span className="text-xs text-[#334144]">{sty.label}</span>
              {statusCounts[status] !== undefined && (
                <span className="text-[10px] font-bold text-[#66757A]">({statusCounts[status]})</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Graph */}
      <div className={`relative bg-white rounded-xl border border-[#E2E8E7] shadow-xs overflow-auto ${selectedNode ? 'mr-80' : ''}`}>
        {loading ? (
          <div className="h-80 flex items-center justify-center">
            <div className="text-center">
              <div className="w-8 h-8 border-4 border-[#006B68] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-xs text-[#66757A]">Building dependency graph…</p>
            </div>
          </div>
        ) : !layout ? (
          <div className="h-80 flex items-center justify-center">
            <div className="text-center">
              <GitBranch className="w-10 h-10 text-[#006B68] mx-auto mb-3 opacity-40" />
              <p className="text-sm font-semibold text-[#172126]">No approval requirements found</p>
              <p className="text-xs text-[#66757A] mt-1">Run approval discovery from the Approvals & Roadmap page first.</p>
            </div>
          </div>
        ) : (
          <svg
            ref={svgRef}
            width={layout.svgWidth}
            height={layout.svgHeight}
            className="min-w-full"
            style={{ display: 'block' }}
          >
            {/* Stage column headers */}
            {[...new Set(layout.nodes.map(n => n.col))].map(col => {
              const stageNode = layout.nodes.find(n => n.col === col);
              const stageName = stageNode?.stage || '';
              const color = STAGE_COLORS[stageName] || '#006B68';
              const x = PADDING + col * COL_GAP;
              return (
                <g key={col}>
                  <rect x={x} y={4} width={NODE_W} height={16} rx={4} fill={color} opacity={0.1} />
                  <text x={x + NODE_W / 2} y={15} textAnchor="middle" fontSize={9} fontWeight="700"
                    fill={color} fontFamily="system-ui, sans-serif">
                    {stageName}
                  </text>
                </g>
              );
            })}

            {/* Edges */}
            <defs>
              <marker id="arrowhead" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
                <polygon points="0 0, 8 3, 0 6" fill="#9ca3af" />
              </marker>
              <marker id="arrowhead-satisfied" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
                <polygon points="0 0, 8 3, 0 6" fill="#059669" />
              </marker>
            </defs>

            {layout.edges.map(edge => {
              const src = layout.nodeById[edge.source];
              const tgt = layout.nodeById[edge.target];
              if (!src || !tgt) return null;
              const x1 = src.x + NODE_W;
              const y1 = src.y + NODE_H / 2;
              const x2 = tgt.x;
              const y2 = tgt.y + NODE_H / 2;
              const midX = (x1 + x2) / 2;
              const color = edge.satisfied ? '#059669' : '#dc2626';
              return (
                <path
                  key={edge.id}
                  d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                  stroke={color}
                  strokeWidth={edge.satisfied ? 1.5 : 2}
                  strokeDasharray={edge.satisfied ? '0' : '5,3'}
                  fill="none"
                  opacity={0.7}
                  markerEnd={edge.satisfied ? 'url(#arrowhead-satisfied)' : 'url(#arrowhead)'}
                />
              );
            })}

            {/* Nodes */}
            {layout.nodes.map(node => {
              const sty = NODE_STATUS_STYLES[node.node_status] || NODE_STATUS_STYLES.NOT_STARTED;
              const isSelected = selectedNode?.id === node.id;
              const label = node.label.length > 22 ? node.label.slice(0, 22) + '…' : node.label;
              const authority = (node.authority || '').length > 24
                ? (node.authority || '').slice(0, 24) + '…'
                : (node.authority || '');

              return (
                <g
                  key={node.id}
                  onClick={() => setSelectedNode(isSelected ? null : node)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={node.x}
                    y={node.y}
                    width={NODE_W}
                    height={NODE_H}
                    rx={8}
                    fill={sty.bg}
                    stroke={isSelected ? '#0A4D46' : sty.border}
                    strokeWidth={isSelected ? 2.5 : 1.5}
                    filter={isSelected ? 'drop-shadow(0 4px 8px rgba(0,0,0,0.15))' : 'drop-shadow(0 1px 3px rgba(0,0,0,0.08))'}
                  />
                  {/* Status dot */}
                  <circle cx={node.x + NODE_W - 10} cy={node.y + 10} r={4} fill={sty.dot} />
                  {/* Approval name */}
                  <text
                    x={node.x + 10}
                    y={node.y + 22}
                    fontSize={10}
                    fontWeight="700"
                    fill={sty.text}
                    fontFamily="system-ui, sans-serif"
                  >
                    {label}
                  </text>
                  {/* Authority */}
                  <text
                    x={node.x + 10}
                    y={node.y + 36}
                    fontSize={8}
                    fill="#6b7280"
                    fontFamily="system-ui, sans-serif"
                  >
                    {authority}
                  </text>
                  {/* Status label */}
                  <rect x={node.x + 8} y={node.y + NODE_H - 20} width={Math.min(NODE_W - 16, sty.label.length * 6.5)} height={13} rx={4} fill={sty.dot} opacity={0.15} />
                  <text
                    x={node.x + 12}
                    y={node.y + NODE_H - 10}
                    fontSize={8}
                    fontWeight="700"
                    fill={sty.dot}
                    fontFamily="system-ui, sans-serif"
                  >
                    {sty.label}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>

      {/* Detail Panel */}
      {selectedNode && (
        <NodeDetailPanel node={selectedNode} onClose={() => setSelectedNode(null)} />
      )}

      {/* Summary table */}
      {graphData?.nodes?.length > 0 && (
        <div className="bg-white rounded-xl border border-[#E2E8E7] p-4 shadow-xs">
          <h2 className="text-sm font-bold text-[#172126] mb-3">All Approvals Overview</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E2E8E7]">
                  <th className="text-left py-2 px-2 text-[#66757A] font-semibold">Approval</th>
                  <th className="text-left py-2 px-2 text-[#66757A] font-semibold">Stage</th>
                  <th className="text-left py-2 px-2 text-[#66757A] font-semibold">Status</th>
                  <th className="text-left py-2 px-2 text-[#66757A] font-semibold">Dependencies</th>
                </tr>
              </thead>
              <tbody>
                {(graphData.nodes || []).map(node => {
                  const sty = NODE_STATUS_STYLES[node.node_status] || NODE_STATUS_STYLES.NOT_STARTED;
                  return (
                    <tr
                      key={node.id}
                      className="border-b border-[#F0F4F4] hover:bg-[#F8FAF9] cursor-pointer"
                      onClick={() => setSelectedNode(node)}
                    >
                      <td className="py-2 px-2 font-medium text-[#172126]">{node.approval_name}</td>
                      <td className="py-2 px-2 text-[#66757A]">{node.stage}</td>
                      <td className="py-2 px-2">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold" style={{ background: sty.bg, color: sty.text }}>
                          {sty.label}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-[#66757A]">
                        {node.dependencies?.length > 0 ? node.dependencies.join(', ') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
