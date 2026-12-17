import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.business import Business
from app.models.approval_requirement import ApprovalRequirement
from app.models.application import Application
from app.models.compliance_due import ComplianceDue
from app.models.risk_item import RiskItem
from app.models.regulatory_change import RegulatoryChange
from app.ai.service import ai_service
from app.rag.service import rag_service


router = APIRouter(
    prefix="/api/ai",
    tags=["AI"]
)


class CopilotRequest(BaseModel):
    question: str
    include_risks: bool = True
    include_regulatory_changes: bool = True


@router.get("/roadmap/{business_id}")
def generate_ai_roadmap(
    business_id: int,
    db: Session = Depends(get_db)
):

    business = (
        db.query(Business)
        .filter(Business.id == business_id)
        .first()
    )

    if not business:
        raise HTTPException(
            status_code=404,
            detail="Business not found"
        )

    requirements = (
        db.query(ApprovalRequirement)
        .filter(
            ApprovalRequirement.business_id == business_id
        )
        .all()
    )

    if not requirements:
        raise HTTPException(
            status_code=404,
            detail="No approval requirements found"
        )

    approvals = []

    for requirement in requirements:

        evidence_query = (
        f"{requirement.approval_name} "
        f"{requirement.category} "
        f"{requirement.authority} "
        f"{requirement.reason}"
    )

        regulatory_evidence = rag_service.search(
            evidence_query,
            top_k=2
    )

        approvals.append({
        "name": requirement.approval_name,
        "authority": requirement.authority,
        "category": requirement.category,
        "priority": requirement.priority,
        "reason": requirement.reason,
        "regulatory_evidence": regulatory_evidence
    })

    business_data = {
        "id": business.id,
        "name": business.name
    }

    roadmap = ai_service.generate_roadmap(
        business=business_data,
        approvals=approvals
    )

    return roadmap


@router.post("/ask")
def ask_ai(
    business_id: int,
    question: str,
    db: Session = Depends(get_db)
):

    business = (
        db.query(Business)
        .filter(Business.id == business_id)
        .first()
    )

    if not business:
        raise HTTPException(
            status_code=404,
            detail="Business not found"
        )

    requirements = (
        db.query(ApprovalRequirement)
        .filter(
            ApprovalRequirement.business_id == business_id
        )
        .all()
    )

    if not requirements:
        raise HTTPException(
            status_code=404,
            detail="No approval requirements found"
        )

    evidence = rag_service.search(
        question,
        top_k=5
    )

    approvals = []

    for requirement in requirements:
        approvals.append({
            "name": requirement.approval_name,
            "authority": requirement.authority,
            "category": requirement.category,
            "priority": requirement.priority,
            "reason": requirement.reason
        })

    business_data = {
        "id": business.id,
        "name": business.name
    }

    answer = ai_service.answer_question(
        business=business_data,
        question=question,
        approvals=approvals,
        regulatory_evidence=evidence
    )

    return {
        "business": business.name,
        "question": question,
        "answer": answer
    }


@router.post("/copilot/{business_id}")
def copilot(
    business_id: int,
    payload: CopilotRequest,
    db: Session = Depends(get_db),
):
    """
    Business-Specific Compliance Copilot.

    Loads the full business context — profile, approvals (with statuses),
    open applications, compliance dues, active risks, and relevant regulatory
    changes — then answers the question using the AI service + RAG evidence.

    Never invents regulations, approval statuses, or government submission results.
    """
    business = db.query(Business).filter(Business.id == business_id).first()
    if not business:
        raise HTTPException(404, "Business not found")

    # Load all context
    from app.routers.business import serialize as serialize_biz
    biz_profile = serialize_biz(business)

    requirements = db.query(ApprovalRequirement).filter(
        ApprovalRequirement.business_id == business_id
    ).all()

    applications = db.query(Application).filter(
        Application.business_id == business_id
    ).all()
    app_status_by_approval = {a.approval_id: a.status for a in applications}

    approvals_context = []
    for req in requirements:
        deps_raw = req.dependencies
        deps = []
        if isinstance(deps_raw, str):
            try:
                deps = json.loads(deps_raw)
            except Exception:
                deps = []
        approvals_context.append({
            "name": req.approval_name,
            "authority": req.authority,
            "category": req.category,
            "stage": req.stage,
            "approval_status": req.approval_status or "REQUIRED",
            "workflow_status": app_status_by_approval.get(req.id, "Not Started"),
            "priority": req.priority,
            "dependencies": deps,
            "timeline": req.timeline,
            "fees": req.fees,
            "validity": req.validity,
            "application_url": req.application_url,
        })

    dues_context = []
    dues = db.query(ComplianceDue).filter(
        ComplianceDue.business_id == business_id,
        ComplianceDue.status != "Paid"
    ).all()
    for due in dues:
        dues_context.append({
            "title": due.title,
            "amount": due.amount,
            "due_date": str(due.due_date) if due.due_date else None,
            "status": due.status,
        })

    risks_context = []
    if payload.include_risks:
        risks = db.query(RiskItem).filter(
            RiskItem.business_id == business_id,
            RiskItem.status != "RESOLVED"
        ).order_by(RiskItem.detected_at.desc()).limit(10).all()
        for r in risks:
            risks_context.append({
                "risk_type": r.risk_type,
                "title": r.title,
                "severity": r.severity,
                "reason": r.reason,
                "required_action": r.required_action,
                "status": r.status,
            })

    reg_changes_context = []
    if payload.include_regulatory_changes:
        changes = db.query(RegulatoryChange).filter(
            RegulatoryChange.active == True
        ).order_by(RegulatoryChange.created_at.desc()).limit(5).all()
        biz_sector = (business.industry or "").lower()
        approval_names_lower = {r.approval_name.lower() for r in requirements}
        for c in changes:
            sectors = []
            if c.affected_sectors:
                try:
                    sectors = [s.lower() for s in json.loads(c.affected_sectors)]
                except Exception:
                    pass
            approvals_list = []
            if c.affected_approvals:
                try:
                    approvals_list = [a.lower() for a in json.loads(c.affected_approvals)]
                except Exception:
                    pass
            sector_hit = any(s in biz_sector or biz_sector in s for s in sectors) if sectors else False
            approval_hit = any(a in approval_names_lower for a in approvals_list) if approvals_list else False
            if sector_hit or approval_hit or (not sectors and not approvals_list):
                reg_changes_context.append({
                    "title": c.title,
                    "description": c.description,
                    "authority": c.authority,
                    "required_action": c.required_action,
                    "effective_date": c.effective_date,
                    "data_label": c.data_label,
                    "severity": c.severity,
                })

    evidence = rag_service.search(payload.question, top_k=5)

    enriched_business = {
        "id": business.id,
        "name": business.name,
        "industry": business.industry,
        "business_type": business.business_type,
        "location": business.location,
        "state": business.state,
        "employees": business.employees,
        "factory": business.factory,
        "pollution_category": business.pollution_category,
        "boiler": business.boiler,
        "hazardous_materials": business.hazardous_materials,
        "import_export": business.import_export,
    }

    if ai_service.available:
        prompt = f"""You are Byte Forge, a business-specific compliance intelligence copilot.

BUSINESS PROFILE:
{json.dumps(enriched_business, indent=2)}

APPROVAL REQUIREMENTS (with current status):
{json.dumps(approvals_context, indent=2)}

PENDING COMPLIANCE DUES:
{json.dumps(dues_context, indent=2) if dues_context else "None"}

ACTIVE COMPLIANCE RISKS:
{json.dumps(risks_context, indent=2) if risks_context else "None"}

RELEVANT REGULATORY CHANGES:
{json.dumps(reg_changes_context, indent=2) if reg_changes_context else "None"}

REGULATORY EVIDENCE FROM KNOWLEDGE BASE:
{json.dumps(evidence, indent=2)}

QUESTION: {payload.question}

STRICT RULES:
1. Answer ONLY using the data provided above.
2. Do NOT invent regulations, approval statuses, fee amounts, or deadlines.
3. Do NOT fabricate government submission outcomes or reference numbers.
4. If information is unavailable, clearly say so.
5. Cite evidence sources when referring to regulatory requirements.
6. Use classifications: REQUIRED / POTENTIALLY REQUIRED / VERIFY / NOT APPLICABLE.
7. For regulatory changes labeled [TEST_SEED], clearly indicate they are demonstration data.

Provide a clear, actionable answer."""
        answer = ai_service._generate(prompt)
    else:
        answer_parts = [f"Based on your business profile for **{business.name}**:\n"]
        q_lower = payload.question.lower()

        if any(kw in q_lower for kw in ["next", "should i do", "what to do", "priority"]):
            not_started = [a for a in approvals_context if a["workflow_status"] == "Not Started" and a["approval_status"] == "REQUIRED"]
            if not_started:
                answer_parts.append("**Next actions based on your compliance requirements:**")
                for a in not_started[:3]:
                    answer_parts.append(f"\n• **{a['name']}** (via {a['authority']}) — {a['stage']} stage. Timeline: {a.get('timeline', 'See authority portal')}.")
            else:
                answer_parts.append("All identified required approvals appear to have applications started.")

        elif any(kw in q_lower for kw in ["block", "blocking", "stuck", "waiting"]):
            blocked = [a for a in approvals_context if a["workflow_status"] == "Not Started" and a.get("dependencies")]
            if blocked:
                answer_parts.append("**Approvals that are blocked by dependencies:**")
                for a in blocked:
                    answer_parts.append(f"\n• **{a['name']}** is waiting on: {', '.join(a['dependencies'])}")
            else:
                answer_parts.append("No dependency-blocked approvals detected.")

        elif any(kw in q_lower for kw in ["risk", "danger", "urgent", "overdue", "attention"]):
            if risks_context:
                critical = [r for r in risks_context if r["severity"] in ("CRITICAL", "HIGH")]
                answer_parts.append(f"**{len(risks_context)} active compliance risks ({len(critical)} critical/high):**")
                for r in risks_context[:5]:
                    answer_parts.append(f"\n• [{r['severity']}] {r['title']} — {r['required_action']}")
            else:
                answer_parts.append("No active compliance risks detected in the Risk Radar.")

        elif any(kw in q_lower for kw in ["changed", "change", "new rule", "update", "regulation"]):
            if reg_changes_context:
                answer_parts.append("**Recent regulatory changes that may affect your business:**")
                for c in reg_changes_context[:3]:
                    answer_parts.append(f"\n• [{c['data_label']}] **{c['title']}** (Effective: {c.get('effective_date', 'TBD')})")
                    answer_parts.append(f"\n  Action: {c.get('required_action', 'Review with authority')}")
            else:
                answer_parts.append("No tracked regulatory changes currently affect your business profile.")

        elif any(kw in q_lower for kw in ["expand", "if i", "what if", "simulate", "add boiler", "increase"]):
            answer_parts.append(
                "To simulate a business change, use the **Change Simulator** feature. "
                "It shows new approvals required, removed approvals, and changed compliance obligations — without modifying your real profile."
            )

        else:
            if evidence:
                answer_parts.append("Based on the indexed regulatory knowledge base:\n")
                for item in evidence[:3]:
                    answer_parts.append(f"• {item.get('text', '').strip()} (Source: {item.get('source', 'N/A')})")
            else:
                answer_parts.append(
                    "I could not find sufficiently relevant regulatory evidence for this question. "
                    "Please verify with the responsible statutory authority directly."
                )

        if dues_context:
            answer_parts.append(f"\n\n⚠️ **Note:** You have {len(dues_context)} pending compliance payment(s) requiring attention.")

        answer_parts.append("\n\n*This answer is based on your actual BizClear compliance data. Verify with the relevant statutory authorities before acting.*")
        answer = "\n".join(answer_parts)

    return {
        "business_id": business_id,
        "business": business.name,
        "question": payload.question,
        "answer": answer,
        "context_loaded": {
            "approvals": len(approvals_context),
            "risks": len(risks_context),
            "regulatory_changes": len(reg_changes_context),
            "dues": len(dues_context),
            "rag_evidence": len(evidence),
        },
        "ai_mode": ai_service.ai_mode,
        "disclaimer": "This copilot answers based on your actual BizClear data. Do not treat this as legal advice.",
    }