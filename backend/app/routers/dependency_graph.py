"""
Dependency Graph Router.
Returns an approval dependency graph (nodes + edges) for a business.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.business import Business
from app.services.dependency_graph import build_dependency_graph

router = APIRouter(prefix="/api/dependency-graph", tags=["Approval Dependency Intelligence"])


@router.get("/{business_id}")
def get_dependency_graph(business_id: int, db: Session = Depends(get_db)):
    """
    Return a dependency graph for the business's approval requirements.

    Returns:
    - nodes: each approval as a node with status (BLOCKED/READY/IN_PROGRESS/SUBMITTED/APPROVED/NOT_STARTED)
    - edges: prerequisite relationships between approvals
    - summary: counts by status
    """
    business = db.query(Business).filter(Business.id == business_id).first()
    if not business:
        raise HTTPException(404, "Business not found")

    graph = build_dependency_graph(business_id, db)
    graph["business_name"] = business.name

    if not graph["nodes"]:
        return {
            **graph,
            "message": "No approval requirements found. Run approval discovery first.",
        }

    return graph
