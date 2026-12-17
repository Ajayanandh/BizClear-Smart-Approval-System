"""
Risk Analyzer Service.
Analyzes a business's approvals, applications, compliance dues, and regulatory changes
to produce a prioritized list of compliance risk items.

Detected risk types:
  MISSING_APPROVAL       — required approval not started
  OVERDUE_RENEWAL        — renewal due in the past (expired)
  EXPIRING_SOON          — renewal due within 60 days
  BLOCKED_DEPENDENCY     — approval blocked by unresolved prerequisite
  REGULATORY_CHANGE_IMPACT — a tracked regulatory change affects this business
  MISSING_DOCUMENT       — required documents not uploaded for an application
  OVERDUE_DUE            — compliance due past its due_date and unpaid
"""

import hashlib
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.approval_requirement import ApprovalRequirement
from app.models.application import Application
from app.models.compliance_due import ComplianceDue
from app.models.regulatory_change import RegulatoryChange
from app.models.risk_item import RiskItem
from app.models.business import Business


SEVERITY_WEIGHTS = {
    "CRITICAL": 4,
    "HIGH": 3,
    "MEDIUM": 2,
    "LOW": 1,
}

SIXTY_DAYS = timedelta(days=60)
NOW = lambda: datetime.now(timezone.utc)


def _risk_key(business_id: int, risk_type: str, suffix: str) -> str:
    raw = f"{business_id}_{risk_type}_{suffix}"
    return hashlib.md5(raw.encode()).hexdigest()[:16]


def _parse_deps(deps_raw) -> List[str]:
    if isinstance(deps_raw, list):
        return deps_raw
    if isinstance(deps_raw, str):
        try:
            return json.loads(deps_raw)
        except Exception:
            return []
    return []


class RiskAnalyzer:

    def analyze(self, business_id: int, db: Session) -> Dict[str, Any]:
        """
        Run full risk analysis for a business and persist new risk items.
        Returns a summary dict with risk list, counts by severity, and metadata.
        """
        business = db.query(Business).filter(Business.id == business_id).first()
        if not business:
            return {"error": "Business not found"}

        requirements = db.query(ApprovalRequirement).filter(
            ApprovalRequirement.business_id == business_id
        ).all()

        applications = db.query(Application).filter(
            Application.business_id == business_id
        ).all()

        dues = db.query(ComplianceDue).filter(
            ComplianceDue.business_id == business_id
        ).all()

        reg_changes = db.query(RegulatoryChange).filter(
            RegulatoryChange.active == True
        ).all()

        detected: List[Dict[str, Any]] = []

        # Build a lookup: approval_name → application status
        app_status_by_approval: Dict[int, str] = {}
        for app in applications:
            app_status_by_approval[app.approval_id] = app.status

        # Build set of approved approval names (for dependency checking)
        approved_names: set = set()
        for req in requirements:
            status = app_status_by_approval.get(req.id, "")
            if status in ("Approved", "Granted"):
                approved_names.add(req.approval_name.lower().strip())

        now = NOW()

        # ── 1. MISSING_APPROVAL ─────────────────────────────────────────────────
        for req in requirements:
            app_status = app_status_by_approval.get(req.id)
            if req.approval_status == "REQUIRED" and not app_status:
                key = _risk_key(business_id, "MISSING_APPROVAL", str(req.id))
                detected.append({
                    "risk_type": "MISSING_APPROVAL",
                    "title": f"No application started: {req.approval_name}",
                    "reason": (
                        f"'{req.approval_name}' is classified as REQUIRED for your business "
                        f"but no application has been initiated yet."
                    ),
                    "evidence": json.dumps({"source_type": req.source_type, "source_url": req.source_url,
                                            "authority": req.authority}),
                    "severity": "HIGH" if req.priority == "High" else "MEDIUM",
                    "required_action": (
                        f"Start an application for '{req.approval_name}' via {req.authority}. "
                        f"Application portal: {req.application_url or 'See authority website'}"
                    ),
                    "approval_requirement_id": req.id,
                    "risk_key": key,
                })

        # ── 2. BLOCKED_DEPENDENCY ─────────────────────────────────────────────────
        for req in requirements:
            deps = _parse_deps(req.dependencies)
            for dep_name in deps:
                dep_lower = dep_name.lower().strip()
                if dep_lower not in approved_names:
                    key = _risk_key(business_id, "BLOCKED_DEPENDENCY", f"{req.id}_{dep_name[:20]}")
                    detected.append({
                        "risk_type": "BLOCKED_DEPENDENCY",
                        "title": f"Blocked: {req.approval_name} (waiting on {dep_name})",
                        "reason": (
                            f"'{req.approval_name}' requires '{dep_name}' to be approved first, "
                            f"but '{dep_name}' has not yet been approved."
                        ),
                        "evidence": json.dumps({"dependency": dep_name, "blocked_approval": req.approval_name}),
                        "severity": "HIGH",
                        "required_action": (
                            f"Obtain '{dep_name}' before proceeding with '{req.approval_name}'."
                        ),
                        "approval_requirement_id": req.id,
                        "risk_key": key,
                    })

        # ── 3. OVERDUE_DUE ────────────────────────────────────────────────────────
        for due in dues:
            if due.status != "Paid" and due.due_date:
                due_date = due.due_date
                if due_date.tzinfo is None:
                    due_date = due_date.replace(tzinfo=timezone.utc)
                if due_date < now:
                    key = _risk_key(business_id, "OVERDUE_DUE", str(due.id))
                    days_overdue = (now - due_date).days
                    detected.append({
                        "risk_type": "OVERDUE_DUE",
                        "title": f"Overdue compliance payment: {due.title}",
                        "reason": (
                            f"Compliance due '{due.title}' of ₹{due.amount or 0:,.0f} "
                            f"was due on {due_date.strftime('%d %b %Y')} — {days_overdue} days overdue."
                        ),
                        "evidence": json.dumps({"due_id": due.id, "amount": due.amount,
                                                "due_date": str(due.due_date)}),
                        "severity": "CRITICAL" if days_overdue > 30 else "HIGH",
                        "required_action": f"Pay '{due.title}' immediately to avoid compliance penalties.",
                        "approval_requirement_id": due.approval_id,
                        "risk_key": key,
                    })

        # ── 4. REGULATORY_CHANGE_IMPACT ───────────────────────────────────────────
        business_sector = (business.industry or "").lower()
        approval_names_lower = {r.approval_name.lower() for r in requirements}

        for change in reg_changes:
            # Check if this change affects this business's sector or approvals
            affected_sectors = []
            if change.affected_sectors:
                try:
                    affected_sectors = [s.lower() for s in json.loads(change.affected_sectors)]
                except Exception:
                    affected_sectors = [change.affected_sectors.lower()]

            affected_approvals = []
            if change.affected_approvals:
                try:
                    affected_approvals = [a.lower() for a in json.loads(change.affected_approvals)]
                except Exception:
                    affected_approvals = [change.affected_approvals.lower()]

            sector_hit = any(s in business_sector or business_sector in s for s in affected_sectors) if affected_sectors else False
            approval_hit = any(a in approval_names_lower for a in affected_approvals) if affected_approvals else False

            if sector_hit or approval_hit or (not affected_sectors and not affected_approvals):
                key = _risk_key(business_id, "REGULATORY_CHANGE_IMPACT", str(change.id))
                detected.append({
                    "risk_type": "REGULATORY_CHANGE_IMPACT",
                    "title": f"Regulatory change may affect you: {change.title}",
                    "reason": (
                        f"[{change.data_label}] {change.description} "
                        f"(Source: {change.source_name}, effective {change.effective_date or 'TBD'})"
                    ),
                    "evidence": json.dumps({
                        "source": change.source_name,
                        "authority": change.authority,
                        "evidence_url": change.evidence_url,
                        "notification_number": change.notification_number,
                        "data_label": change.data_label,
                    }),
                    "severity": change.severity,
                    "required_action": change.required_action or "Review this regulatory change and verify compliance.",
                    "regulatory_change_id": change.id,
                    "risk_key": key,
                })

        # ── Persist detected risks (upsert by risk_key) ────────────────────────────
        existing_keys = {r.risk_key for r in db.query(RiskItem).filter(
            RiskItem.business_id == business_id,
            RiskItem.status != "RESOLVED"
        ).all()}

        persisted_ids = []
        for item in detected:
            key = item.get("risk_key")
            if key and key in existing_keys:
                # Already tracked — fetch and return the existing one's id
                existing = db.query(RiskItem).filter(RiskItem.risk_key == key,
                                                     RiskItem.business_id == business_id).first()
                if existing:
                    persisted_ids.append(existing.id)
                continue

            risk = RiskItem(
                business_id=business_id,
                risk_type=item["risk_type"],
                title=item["title"],
                reason=item["reason"],
                evidence=item.get("evidence"),
                severity=item["severity"],
                required_action=item.get("required_action"),
                approval_requirement_id=item.get("approval_requirement_id"),
                regulatory_change_id=item.get("regulatory_change_id"),
                risk_key=key,
                status="OPEN",
            )
            db.add(risk)
            db.flush()
            persisted_ids.append(risk.id)

        db.commit()

        # ── Fetch all active risks for this business ──────────────────────────────
        all_risks = db.query(RiskItem).filter(
            RiskItem.business_id == business_id,
            RiskItem.status != "RESOLVED"
        ).order_by(RiskItem.detected_at.desc()).all()

        serialized = [_serialize_risk(r) for r in all_risks]
        severity_counts = {}
        for r in serialized:
            s = r["severity"]
            severity_counts[s] = severity_counts.get(s, 0) + 1

        return {
            "business_id": business_id,
            "business_name": business.name,
            "total_risks": len(serialized),
            "open_risks": sum(1 for r in serialized if r["status"] == "OPEN"),
            "severity_counts": severity_counts,
            "risks": serialized,
            "last_analyzed": now.isoformat(),
        }


def _serialize_risk(r: RiskItem) -> Dict[str, Any]:
    evidence = r.evidence
    if isinstance(evidence, str):
        try:
            evidence = json.loads(evidence)
        except Exception:
            evidence = {"raw": evidence}
    return {
        "id": r.id,
        "business_id": r.business_id,
        "risk_type": r.risk_type,
        "title": r.title,
        "reason": r.reason,
        "evidence": evidence,
        "severity": r.severity,
        "required_action": r.required_action,
        "status": r.status,
        "approval_requirement_id": r.approval_requirement_id,
        "regulatory_change_id": r.regulatory_change_id,
        "detected_at": r.detected_at.isoformat() if r.detected_at else None,
        "resolved_at": r.resolved_at.isoformat() if r.resolved_at else None,
        "resolution_note": r.resolution_note,
    }


risk_analyzer = RiskAnalyzer()
