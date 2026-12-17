"""
Business Change Simulator Router.
Accepts a proposed business change payload, runs a simulation against the
existing rule engine + regulatory catalog, and returns a compliance diff.

CRITICAL: This router NEVER modifies the database.
All simulation results are ephemeral and clearly labeled as such.
"""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.business import Business
from app.services.simulator import simulate_business_change, SIMULATABLE_FIELDS

router = APIRouter(prefix="/api/simulator", tags=["Business Change Simulator"])


class SimulationRequest(BaseModel):
    # Business profile change fields — all optional
    industry: Optional[str] = None
    sub_sector: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    location: Optional[str] = None
    business_type: Optional[str] = None
    business_activity: Optional[str] = None
    products: Optional[Any] = None
    investment: Optional[float] = None
    employees: Optional[int] = None
    factory: Optional[bool] = None
    production_capacity: Optional[str] = None
    land_type: Optional[str] = None
    land_area: Optional[float] = None
    building_area: Optional[float] = None
    pollution_category: Optional[str] = None
    hazardous_materials: Optional[bool] = None
    hazardous_details: Optional[str] = None
    water_usage: Optional[str] = None
    water_requirement: Optional[float] = None
    waste_generation: Optional[str] = None
    power_requirement: Optional[str] = None
    electricity_requirement: Optional[float] = None
    import_export: Optional[bool] = None
    boiler: Optional[bool] = None
    boiler_details: Optional[str] = None


@router.post("/{business_id}")
def run_simulation(
    business_id: int,
    payload: SimulationRequest,
    db: Session = Depends(get_db),
):
    """
    Run a "What If?" business change simulation.

    Accepts proposed changes to the business profile and returns:
    - A compliance diff: new approvals required, removed approvals, changed status
    - Base vs proposed profile comparison
    - Impact summary

    ⚠️ No database changes are made. This is a preview only.
    """
    business = db.query(Business).filter(Business.id == business_id).first()
    if not business:
        raise HTTPException(404, "Business not found")

    # Extract only non-None fields from the request
    proposed_changes: Dict[str, Any] = {
        k: v for k, v in payload.model_dump().items()
        if v is not None and k in SIMULATABLE_FIELDS
    }

    if not proposed_changes:
        raise HTTPException(400, "No changes specified. Provide at least one field to simulate.")

    result = simulate_business_change(business_id, proposed_changes, db)

    if "error" in result:
        raise HTTPException(404, result["error"])

    return result


@router.get("/{business_id}/fields")
def get_simulatable_fields(business_id: int, db: Session = Depends(get_db)):
    """Return the current business profile and list of fields that can be simulated."""
    business = db.query(Business).filter(Business.id == business_id).first()
    if not business:
        raise HTTPException(404, "Business not found")

    from app.routers.business import serialize
    profile = serialize(business)

    return {
        "business_id": business_id,
        "business_name": business.name,
        "current_profile": {k: profile.get(k) for k in SIMULATABLE_FIELDS if k in profile},
        "simulatable_fields": sorted(list(SIMULATABLE_FIELDS)),
        "note": "Change any of these fields to simulate the compliance impact.",
    }
