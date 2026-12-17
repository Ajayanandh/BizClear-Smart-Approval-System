"""
Risk Radar Router.
Runs the risk analyzer and serves risk items with resolve/acknowledge endpoints.
"""

import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.business import Business
from app.models.risk_item import RiskItem
from app.services.risk_analyzer import risk_analyzer, _serialize_risk

router = APIRouter(prefix="/api/risk-radar", tags=["Compliance Risk Radar"])


class RiskStatusUpdate(BaseModel):
    resolution_note: Optional[str] = None


@router.get("/{business_id}")
def get_risk_radar(
    business_id: int,
    refresh: bool = True,
    db: Session = Depends(get_db),
):
    """
    Get the compliance risk radar for a business.
    If refresh=True (default), re-runs the risk analyzer to detect new risks
    before returning results.
    """
    business = db.query(Business).filter(Business.id == business_id).first()
    if not business:
        raise HTTPException(404, "Business not found")

    # Seed regulatory changes if none exist yet
    from app.routers.regulatory_changes import seed_regulatory_changes
    seed_regulatory_changes(db)

    if refresh:
        return risk_analyzer.analyze(business_id, db)

    # Return persisted risks without re-running
    risks = db.query(RiskItem).filter(
        RiskItem.business_id == business_id
    ).order_by(RiskItem.detected_at.desc()).all()

    serialized = [_serialize_risk(r) for r in risks]
    severity_counts: dict = {}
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
    }


@router.post("/{business_id}/risks/{risk_id}/acknowledge")
def acknowledge_risk(
    business_id: int,
    risk_id: int,
    data: RiskStatusUpdate = RiskStatusUpdate(),
    db: Session = Depends(get_db),
):
    """Acknowledge a risk — marks it as ACKNOWLEDGED (not yet resolved)."""
    risk = db.query(RiskItem).filter(
        RiskItem.id == risk_id,
        RiskItem.business_id == business_id
    ).first()
    if not risk:
        raise HTTPException(404, "Risk item not found")
    if risk.status == "RESOLVED":
        raise HTTPException(400, "Risk is already resolved")

    risk.status = "ACKNOWLEDGED"
    if data.resolution_note:
        risk.resolution_note = data.resolution_note
    risk.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"message": "Risk acknowledged", "risk": _serialize_risk(risk)}


@router.post("/{business_id}/risks/{risk_id}/resolve")
def resolve_risk(
    business_id: int,
    risk_id: int,
    data: RiskStatusUpdate = RiskStatusUpdate(),
    db: Session = Depends(get_db),
):
    """Resolve a risk — marks it as RESOLVED with an optional resolution note."""
    risk = db.query(RiskItem).filter(
        RiskItem.id == risk_id,
        RiskItem.business_id == business_id
    ).first()
    if not risk:
        raise HTTPException(404, "Risk item not found")

    risk.status = "RESOLVED"
    risk.resolved_at = datetime.now(timezone.utc)
    risk.resolution_note = data.resolution_note or "Resolved by business."
    risk.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"message": "Risk resolved", "risk": _serialize_risk(risk)}


@router.post("/{business_id}/refresh")
def refresh_risk_radar(business_id: int, db: Session = Depends(get_db)):
    """Force a full re-analysis of risks for this business."""
    business = db.query(Business).filter(Business.id == business_id).first()
    if not business:
        raise HTTPException(404, "Business not found")

    from app.routers.regulatory_changes import seed_regulatory_changes
    seed_regulatory_changes(db)

    return risk_analyzer.analyze(business_id, db)


@router.get("/{business_id}/summary")
def get_risk_summary(business_id: int, db: Session = Depends(get_db)):
    """Lightweight risk count summary — for dashboard widgets."""
    business = db.query(Business).filter(Business.id == business_id).first()
    if not business:
        raise HTTPException(404, "Business not found")

    risks = db.query(RiskItem).filter(
        RiskItem.business_id == business_id,
        RiskItem.status != "RESOLVED"
    ).all()

    severity_counts: dict = {}
    type_counts: dict = {}
    for r in risks:
        severity_counts[r.severity] = severity_counts.get(r.severity, 0) + 1
        type_counts[r.risk_type] = type_counts.get(r.risk_type, 0) + 1

    return {
        "business_id": business_id,
        "total_open": len(risks),
        "critical": severity_counts.get("CRITICAL", 0),
        "high": severity_counts.get("HIGH", 0),
        "medium": severity_counts.get("MEDIUM", 0),
        "low": severity_counts.get("LOW", 0),
        "by_type": type_counts,
    }
