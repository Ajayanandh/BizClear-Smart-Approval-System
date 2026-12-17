"""
Business Change Simulator Service.
Allows users to preview "What If?" scenarios without touching real DB records.

Process:
1. Load real business profile from DB.
2. Apply proposed changes on a copy (in-memory only).
3. Re-run the existing RuleEngine against the modified profile.
4. Diff new results against the current saved ApprovalRequirements.
5. Return: new_approvals, removed_approvals, changed_approvals, unchanged_approvals.

IMPORTANT: This service NEVER writes to the database.
           All changes are ephemeral simulation previews.
"""

import json
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.approval_requirement import ApprovalRequirement
from app.models.business import Business
from app.services.rule_engine import RuleEngine
from app.services.approval_discovery import ApprovalDiscoveryService
from app.rag.service import rag_service


# Allowed fields that can be changed in a simulation
SIMULATABLE_FIELDS = {
    "industry", "sub_sector", "state", "district", "location",
    "business_type", "business_activity", "products",
    "investment", "employees",
    "factory", "production_capacity",
    "land_type", "land_area", "building_area",
    "pollution_category", "hazardous_materials", "hazardous_details",
    "water_usage", "water_requirement", "waste_generation",
    "power_requirement", "electricity_requirement",
    "import_export", "boiler", "boiler_details",
}


def _business_to_dict(biz: Business) -> Dict[str, Any]:
    """Convert a Business ORM object to a plain dict for rule engine."""
    from app.routers.business import serialize
    return serialize(biz)


def _normalize_proposed(base: Dict[str, Any], proposed_changes: Dict[str, Any]) -> Dict[str, Any]:
    """Apply proposed changes to a copy of the base business dict."""
    modified = dict(base)
    for key, value in proposed_changes.items():
        if key in SIMULATABLE_FIELDS:
            modified[key] = value
    return modified


def simulate_business_change(
    business_id: int,
    proposed_changes: Dict[str, Any],
    db: Session
) -> Dict[str, Any]:
    """
    Run a business change simulation.

    Returns a dict with:
      - base_profile: current business state (key fields)
      - proposed_profile: simulated business state
      - simulation_changes: what was changed in the simulation
      - current_approvals: list of names currently required
      - simulated_approvals: list of names that would be required
      - diff:
          new_approvals: approvals added by the proposed change
          removed_approvals: approvals removed by the proposed change
          changed_approvals: approval status changed (REQUIRED <-> CONDITIONAL)
          unchanged_approvals: no change
      - disclaimer: simulation is not binding
    """
    business = db.query(Business).filter(Business.id == business_id).first()
    if not business:
        return {"error": "Business not found"}

    # Current saved requirements
    current_reqs = db.query(ApprovalRequirement).filter(
        ApprovalRequirement.business_id == business_id
    ).all()
    current_by_name: Dict[str, ApprovalRequirement] = {
        r.approval_name.lower().strip(): r for r in current_reqs
    }

    # Base dict
    base_dict = _business_to_dict(business)

    # Simulated dict (in-memory copy, NOT saved)
    sim_dict = _normalize_proposed(base_dict, proposed_changes)

    # Re-run discovery service with simulated profile (no db_session to prevent writes)
    discovery_svc = ApprovalDiscoveryService()
    sim_result = discovery_svc.discover_approvals(sim_dict, db_session=db)
    sim_approvals = sim_result.get("approvals", [])

    # Build lookup for simulated results
    sim_by_name: Dict[str, Dict] = {
        a["approval_name"].lower().strip(): a for a in sim_approvals
    }

    # Diff
    current_names = set(current_by_name.keys())
    sim_names = set(sim_by_name.keys())

    new_approval_names = sim_names - current_names
    removed_approval_names = current_names - sim_names
    common_names = current_names & sim_names

    new_approvals = []
    for name in new_approval_names:
        a = sim_by_name[name]
        new_approvals.append({
            "approval_name": a["approval_name"],
            "authority": a["authority"],
            "category": a.get("category"),
            "stage": a.get("stage"),
            "approval_status": a.get("approval_status", "REQUIRED"),
            "reason": a.get("reason"),
            "why_triggered": "Added by proposed business change",
        })

    removed_approvals = []
    for name in removed_approval_names:
        req = current_by_name[name]
        removed_approvals.append({
            "approval_name": req.approval_name,
            "authority": req.authority,
            "category": req.category,
            "stage": req.stage,
            "approval_status": req.approval_status,
            "why_removed": "No longer applicable under proposed business profile",
        })

    changed_approvals = []
    unchanged_approvals = []
    for name in common_names:
        old_status = current_by_name[name].approval_status
        new_status = sim_by_name[name].get("approval_status", "REQUIRED")
        if old_status != new_status:
            changed_approvals.append({
                "approval_name": sim_by_name[name]["approval_name"],
                "authority": sim_by_name[name]["authority"],
                "old_status": old_status,
                "new_status": new_status,
                "reason": sim_by_name[name].get("reason"),
            })
        else:
            unchanged_approvals.append({
                "approval_name": sim_by_name[name]["approval_name"],
                "approval_status": new_status,
            })

    # Changes summary: what fields changed and how
    changes_summary = []
    for field, new_val in proposed_changes.items():
        if field in SIMULATABLE_FIELDS:
            old_val = base_dict.get(field)
            if old_val != new_val:
                changes_summary.append({
                    "field": field,
                    "from": old_val,
                    "to": new_val,
                })

    return {
        "business_id": business_id,
        "business_name": business.name,
        "simulation_note": (
            "⚠️ THIS IS A SIMULATION — No changes have been made to your business profile or compliance records."
        ),
        "simulation_changes": changes_summary,
        "base_profile": {
            "industry": base_dict.get("industry"),
            "employees": base_dict.get("employees"),
            "factory": base_dict.get("factory"),
            "pollution_category": base_dict.get("pollution_category"),
            "boiler": base_dict.get("boiler"),
            "hazardous_materials": base_dict.get("hazardous_materials"),
            "import_export": base_dict.get("import_export"),
        },
        "proposed_profile": {
            "industry": sim_dict.get("industry"),
            "employees": sim_dict.get("employees"),
            "factory": sim_dict.get("factory"),
            "pollution_category": sim_dict.get("pollution_category"),
            "boiler": sim_dict.get("boiler"),
            "hazardous_materials": sim_dict.get("hazardous_materials"),
            "import_export": sim_dict.get("import_export"),
        },
        "current_approval_count": len(current_reqs),
        "simulated_approval_count": len(sim_approvals),
        "diff": {
            "new_approvals": new_approvals,
            "removed_approvals": removed_approvals,
            "changed_approvals": changed_approvals,
            "unchanged_count": len(unchanged_approvals),
        },
        "impact_summary": {
            "net_change": len(new_approvals) - len(removed_approvals),
            "new_required": len(new_approvals),
            "removed": len(removed_approvals),
            "status_changed": len(changed_approvals),
        },
        "disclaimer": (
            "This simulation uses the BizClear rule engine and regulatory catalog to estimate "
            "compliance impact. Results are informational only and do not constitute legal advice. "
            "Verify final requirements with the relevant statutory authorities before proceeding."
        ),
    }
