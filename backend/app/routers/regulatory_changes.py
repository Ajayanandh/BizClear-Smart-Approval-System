"""
Regulatory Changes Router.
Tracks verified and seed regulatory source changes and their impact on businesses.
"""

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.regulatory_change import RegulatoryChange
from app.models.approval_requirement import ApprovalRequirement
from app.models.business import Business

router = APIRouter(prefix="/api/regulatory-changes", tags=["Regulatory Change Intelligence"])


def require_officer(x_role: str = Header("applicant")):
    role = x_role.lower()
    if role not in {"officer", "admin", "compliance_officer"}:
        raise HTTPException(403, "Officer or administrator role required")
    return role


class RegulatoryChangeCreate(BaseModel):
    source_name: str
    authority: str
    jurisdiction: str = "State"
    source_url: Optional[str] = None
    change_type: str = "Amendment"
    title: str
    description: str
    affected_sectors: Optional[List[str]] = None
    affected_approvals: Optional[List[str]] = None
    required_action: Optional[str] = None
    evidence_url: Optional[str] = None
    notification_number: Optional[str] = None
    effective_date: Optional[str] = None
    data_label: str = "[TEST_SEED]"
    severity: str = "MEDIUM"


def _serialize_change(c: RegulatoryChange) -> Dict[str, Any]:
    sectors = c.affected_sectors
    if isinstance(sectors, str):
        try:
            sectors = json.loads(sectors)
        except Exception:
            sectors = [sectors] if sectors else []

    approvals = c.affected_approvals
    if isinstance(approvals, str):
        try:
            approvals = json.loads(approvals)
        except Exception:
            approvals = [approvals] if approvals else []

    return {
        "id": c.id,
        "source_name": c.source_name,
        "authority": c.authority,
        "jurisdiction": c.jurisdiction,
        "source_url": c.source_url,
        "change_type": c.change_type,
        "title": c.title,
        "description": c.description,
        "affected_sectors": sectors or [],
        "affected_approvals": approvals or [],
        "required_action": c.required_action,
        "evidence_url": c.evidence_url,
        "notification_number": c.notification_number,
        "effective_date": c.effective_date,
        "data_label": c.data_label,
        "severity": c.severity,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "created_by": c.created_by,
        "active": c.active,
    }


@router.get("")
def list_regulatory_changes(
    sector: Optional[str] = None,
    authority: Optional[str] = None,
    severity: Optional[str] = None,
    active_only: bool = True,
    db: Session = Depends(get_db),
):
    """List all tracked regulatory changes with optional filters."""
    # Ensure seed data is present on first call
    seed_regulatory_changes(db)
    q = db.query(RegulatoryChange)
    if active_only:
        q = q.filter(RegulatoryChange.active == True)
    if severity:
        q = q.filter(RegulatoryChange.severity == severity.upper())
    if authority:
        q = q.filter(RegulatoryChange.authority.ilike(f"%{authority}%"))

    changes = q.order_by(RegulatoryChange.created_at.desc()).all()

    if sector:
        sector_lower = sector.lower()
        filtered = []
        for c in changes:
            sectors = c.affected_sectors or ""
            if isinstance(sectors, str):
                try:
                    sectors = json.loads(sectors)
                except Exception:
                    sectors = [sectors]
            if not sectors or any(sector_lower in s.lower() for s in sectors):
                filtered.append(c)
        changes = filtered

    serialized = [_serialize_change(c) for c in changes]
    return {
        "count": len(serialized),
        "changes": serialized,
    }


@router.get("/impact/{business_id}")
def get_impact_for_business(business_id: int, db: Session = Depends(get_db)):
    """
    Return which regulatory changes affect this specific business
    based on sector match and approval name match.
    """
    business = db.query(Business).filter(Business.id == business_id).first()
    if not business:
        raise HTTPException(404, "Business not found")

    requirements = db.query(ApprovalRequirement).filter(
        ApprovalRequirement.business_id == business_id
    ).all()
    approval_names_lower = {r.approval_name.lower() for r in requirements}
    business_sector = (business.industry or "").lower()

    all_changes = db.query(RegulatoryChange).filter(RegulatoryChange.active == True).all()

    affected = []
    for c in all_changes:
        sectors = []
        if c.affected_sectors:
            try:
                sectors = [s.lower() for s in json.loads(c.affected_sectors)]
            except Exception:
                sectors = [c.affected_sectors.lower()]

        approvals = []
        if c.affected_approvals:
            try:
                approvals = [a.lower() for a in json.loads(c.affected_approvals)]
            except Exception:
                approvals = [c.affected_approvals.lower()]

        sector_hit = any(s in business_sector or business_sector in s for s in sectors) if sectors else False
        approval_hit = any(a in approval_names_lower for a in approvals) if approvals else False
        universal = not sectors and not approvals

        if sector_hit or approval_hit or universal:
            item = _serialize_change(c)
            item["impact_reason"] = (
                "Sector match" if sector_hit else
                "Approval name match" if approval_hit else
                "Universal regulatory change"
            )
            affected.append(item)

    return {
        "business_id": business_id,
        "business_name": business.name,
        "affected_count": len(affected),
        "changes": affected,
    }


@router.get("/{change_id}")
def get_regulatory_change(change_id: int, db: Session = Depends(get_db)):
    c = db.query(RegulatoryChange).filter(RegulatoryChange.id == change_id).first()
    if not c:
        raise HTTPException(404, "Regulatory change not found")
    return _serialize_change(c)


@router.post("")
def create_regulatory_change(
    data: RegulatoryChangeCreate,
    db: Session = Depends(get_db),
    role=Depends(require_officer),
):
    """Add a new regulatory change record (officer/admin only)."""
    change = RegulatoryChange(
        source_name=data.source_name,
        authority=data.authority,
        jurisdiction=data.jurisdiction,
        source_url=data.source_url,
        change_type=data.change_type,
        title=data.title,
        description=data.description,
        affected_sectors=json.dumps(data.affected_sectors or []),
        affected_approvals=json.dumps(data.affected_approvals or []),
        required_action=data.required_action,
        evidence_url=data.evidence_url,
        notification_number=data.notification_number,
        effective_date=data.effective_date,
        data_label=data.data_label,
        severity=data.severity.upper(),
        created_by=role,
    )
    db.add(change)
    db.commit()
    db.refresh(change)
    return {"message": "Regulatory change recorded", "id": change.id, "change": _serialize_change(change)}


@router.delete("/{change_id}")
def deactivate_regulatory_change(
    change_id: int,
    db: Session = Depends(get_db),
    role=Depends(require_officer),
):
    c = db.query(RegulatoryChange).filter(RegulatoryChange.id == change_id).first()
    if not c:
        raise HTTPException(404, "Regulatory change not found")
    c.active = False
    db.commit()
    return {"message": "Regulatory change deactivated", "id": change_id}


# ── Seed test data on import ───────────────────────────────────────────────────
def seed_regulatory_changes(db: Session):
    """Seed demonstration regulatory change records if table is empty."""
    count = db.query(RegulatoryChange).count()
    if count > 0:
        return

    seed_data = [
        {
            "source_name": "Tamil Nadu Pollution Control Board (TNPCB)",
            "authority": "TNPCB",
            "jurisdiction": "State",
            "source_url": "https://tnpcb.gov.in/",
            "change_type": "Fee Revision",
            "title": "[TEST_SEED] TNPCB Consent to Operate — Annual Renewal Fee Revision 2026",
            "description": "TNPCB revised the Consent to Operate (CTO) annual renewal fees for Orange and Red category industries by 15% effective April 2026.",
            "affected_sectors": json.dumps(["Manufacturing", "Chemical", "Pharmaceutical"]),
            "affected_approvals": json.dumps(["Consent to Operate (CTO) — Annual Renewal"]),
            "required_action": "Businesses with CTO renewal due after April 2026 must pay revised fees. Verify current fee schedule at TNPCB OCMMS portal.",
            "evidence_url": "https://tnpcb.gov.in/ocmms/",
            "notification_number": "TNPCB/HO/CTO/2026/001 [TEST_SEED]",
            "effective_date": "2026-04-01",
            "data_label": "[TEST_SEED]",
            "severity": "MEDIUM",
        },
        {
            "source_name": "Directorate of Industrial Safety and Health (DISH)",
            "authority": "DISH Tamil Nadu",
            "jurisdiction": "State",
            "source_url": "https://dish.tn.gov.in/",
            "change_type": "Procedure Change",
            "title": "[TEST_SEED] Factory Licence Renewal — Digital Submission Mandatory from 2026",
            "description": "DISH Tamil Nadu mandates all Factory Licence (Section 7) renewals to be submitted exclusively through the digital portal. Physical submissions at district offices are discontinued.",
            "affected_sectors": json.dumps(["Manufacturing", "Textile", "Food Processing"]),
            "affected_approvals": json.dumps(["Factory Licence & Registration (Section 7)"]),
            "required_action": "Register on DISH Tamil Nadu portal and submit renewal digitally. Physical form submissions will not be accepted after June 2026.",
            "evidence_url": "https://dish.tn.gov.in/",
            "notification_number": "DISH/TN/DIGITAL/2026 [TEST_SEED]",
            "effective_date": "2026-06-01",
            "data_label": "[TEST_SEED]",
            "severity": "HIGH",
        },
        {
            "source_name": "Ministry of Environment, Forest and Climate Change (MoEFCC)",
            "authority": "Central Government — MoEFCC",
            "jurisdiction": "Central",
            "source_url": "https://cpcb.nic.in/",
            "change_type": "Amendment",
            "title": "[TEST_SEED] Plastic Waste Management Rules Amendment — EPR Registration Mandatory",
            "description": "Under the Plastic Waste Management (Amendment) Rules, 2026, all manufacturers using plastic packaging must register on the CPCB EPR portal and meet Extended Producer Responsibility targets.",
            "affected_sectors": json.dumps(["Manufacturing", "FMCG", "Food Processing", "Pharmaceutical"]),
            "affected_approvals": json.dumps(["Plastic Waste EPR Registration"]),
            "required_action": "Register on CPCB EPR portal at https://eprnp.gov.in/ and submit compliance plan. Deadline: December 31, 2026.",
            "evidence_url": "https://eprnp.gov.in/",
            "notification_number": "G.S.R. 123(E) [TEST_SEED]",
            "effective_date": "2026-01-01",
            "data_label": "[TEST_SEED]",
            "severity": "HIGH",
        },
        {
            "source_name": "Tamil Nadu Single Window System (TNSWS)",
            "authority": "DPIIT & Guidance TN",
            "jurisdiction": "State / Central",
            "source_url": "https://tnswp.com/",
            "change_type": "New Notification",
            "title": "[TEST_SEED] TNSWS Integration — All Central Approvals via Unified Portal",
            "description": "TNSWS now serves as the unified single-window for 400+ clearances. All new filings can be initiated directly from tnswp.com.",
            "affected_sectors": json.dumps([]),
            "affected_approvals": json.dumps(["Importer Exporter Code (IEC) Issuance", "State Manufacturing Food License (FSSAI)"]),
            "required_action": "Use TNSWS portal for new applications. Create business account at tnswp.com with registered credentials.",
            "evidence_url": "https://tnswp.com/",
            "notification_number": "TNSWS/TN/2026 [TEST_SEED]",
            "effective_date": "2026-01-01",
            "data_label": "[TEST_SEED]",
            "severity": "MEDIUM",
        },
    ]

    for item in seed_data:
        db.add(RegulatoryChange(**item))
    db.commit()
