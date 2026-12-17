"""
Dependency Graph Service.
Builds an approval dependency graph (nodes + directed edges) from the
`dependencies` JSON field already stored in ApprovalRequirement records.

Node status computation:
  APPROVED     — application for this requirement is Approved/Granted
  SUBMITTED    — application submitted, under review
  IN_PROGRESS  — application is a draft
  READY        — all dependencies are APPROVED; can be applied for now
  BLOCKED      — one or more dependencies are NOT yet APPROVED
  NOT_STARTED  — no application yet (no dependency issues)
"""

import json
from typing import Any, Dict, List, Optional, Set

from sqlalchemy.orm import Session

from app.models.approval_requirement import ApprovalRequirement
from app.models.application import Application


def _parse_deps(raw) -> List[str]:
    if isinstance(raw, list):
        return raw
    if isinstance(raw, str):
        try:
            return json.loads(raw)
        except Exception:
            return []
    return []


STAGE_ORDER = {
    "Pre-Establishment": 0,
    "Land & Construction": 1,
    "Pre-Operation": 2,
    "Operation": 3,
    "Ongoing Compliance / Renewal": 4,
}


def build_dependency_graph(business_id: int, db: Session) -> Dict[str, Any]:
    """
    Returns a graph dict:
    {
        nodes: [...],  # approval nodes with status, stage, metadata
        edges: [...],  # directed prerequisite edges {source, target}
        summary: {...}
    }
    """
    requirements = db.query(ApprovalRequirement).filter(
        ApprovalRequirement.business_id == business_id
    ).all()

    if not requirements:
        return {"nodes": [], "edges": [], "summary": {"total": 0}}

    applications = db.query(Application).filter(
        Application.business_id == business_id
    ).all()

    # Map approval_requirement_id → application status
    app_status_by_req_id: Dict[int, str] = {}
    for app in applications:
        if app.approval_id:
            app_status_by_req_id[app.approval_id] = app.status

    # Build name → requirement lookup (case-insensitive)
    name_to_req: Dict[str, ApprovalRequirement] = {}
    for req in requirements:
        key = req.approval_name.lower().strip()
        name_to_req[key] = req

    # Build set of approved names
    approved_req_ids: Set[int] = set()
    approved_names: Set[str] = set()
    for req in requirements:
        status = app_status_by_req_id.get(req.id, "")
        if status in ("Approved", "Granted"):
            approved_req_ids.add(req.id)
            approved_names.add(req.approval_name.lower().strip())

    def _compute_node_status(req: ApprovalRequirement) -> str:
        app_status = app_status_by_req_id.get(req.id)
        if app_status in ("Approved", "Granted"):
            return "APPROVED"
        if app_status in ("Submitted", "Under Review", "Pending Verification"):
            return "SUBMITTED"
        if app_status in ("Draft",):
            return "IN_PROGRESS"
        # Not started — check deps
        deps = _parse_deps(req.dependencies)
        if deps:
            for dep in deps:
                if dep.lower().strip() not in approved_names:
                    return "BLOCKED"
            return "READY"
        return "NOT_STARTED"

    # Build nodes
    nodes = []
    req_id_to_node_id: Dict[int, str] = {}

    # Sort by stage then priority
    priority_weight = {"High": 0, "Medium": 1, "Low": 2}
    sorted_reqs = sorted(
        requirements,
        key=lambda r: (STAGE_ORDER.get(r.stage or "Pre-Operation", 2),
                       priority_weight.get(r.priority or "Medium", 1))
    )

    for idx, req in enumerate(sorted_reqs):
        node_id = f"node_{req.id}"
        req_id_to_node_id[req.id] = node_id
        node_status = _compute_node_status(req)

        docs = req.documents_required
        if isinstance(docs, str):
            try:
                docs = json.loads(docs)
            except Exception:
                docs = []

        ev = req.regulatory_evidence
        if isinstance(ev, str):
            try:
                ev = json.loads(ev)
            except Exception:
                ev = []

        nodes.append({
            "id": node_id,
            "approval_id": req.id,
            "label": req.approval_name,
            "approval_name": req.approval_name,
            "authority": req.authority,
            "category": req.category,
            "stage": req.stage or "Pre-Operation",
            "stage_order": STAGE_ORDER.get(req.stage or "Pre-Operation", 2),
            "priority": req.priority,
            "approval_status": req.approval_status or "REQUIRED",
            "node_status": node_status,
            "workflow_status": app_status_by_req_id.get(req.id, "Not Started"),
            "dependencies": _parse_deps(req.dependencies),
            "documents_required": docs if isinstance(docs, list) else [],
            "fees": req.fees,
            "validity": req.validity,
            "timeline": req.timeline,
            "application_url": req.application_url,
            "source_url": req.source_url,
            "source_type": req.source_type,
            "regulatory_evidence": ev if isinstance(ev, list) else [],
            "description": req.description,
            "reason": req.reason,
            "confidence": req.confidence,
            "last_verified": req.last_verified,
            # Grid position — by stage column and index within stage
            "col": STAGE_ORDER.get(req.stage or "Pre-Operation", 2),
        })

    # Compute row positions within each column
    col_counters: Dict[int, int] = {}
    for node in nodes:
        col = node["col"]
        col_counters[col] = col_counters.get(col, 0)
        node["row"] = col_counters[col]
        col_counters[col] += 1

    # Build edges (source = prerequisite, target = dependent approval)
    edges = []
    seen_edges: Set[tuple] = set()

    for req in requirements:
        deps = _parse_deps(req.dependencies)
        target_node_id = req_id_to_node_id.get(req.id)
        if not target_node_id:
            continue
        for dep_name in deps:
            dep_req = name_to_req.get(dep_name.lower().strip())
            if dep_req:
                source_node_id = req_id_to_node_id.get(dep_req.id)
                if source_node_id and source_node_id != target_node_id:
                    edge_key = (source_node_id, target_node_id)
                    if edge_key not in seen_edges:
                        seen_edges.add(edge_key)
                        edges.append({
                            "id": f"edge_{source_node_id}_{target_node_id}",
                            "source": source_node_id,
                            "target": target_node_id,
                            "source_label": dep_req.approval_name,
                            "target_label": req.approval_name,
                            "satisfied": dep_req.id in approved_req_ids,
                        })

    # Summary counts
    status_counts: Dict[str, int] = {}
    for node in nodes:
        s = node["node_status"]
        status_counts[s] = status_counts.get(s, 0) + 1

    return {
        "business_id": business_id,
        "nodes": nodes,
        "edges": edges,
        "summary": {
            "total": len(nodes),
            "status_counts": status_counts,
            "has_blockers": status_counts.get("BLOCKED", 0) > 0,
        },
    }
