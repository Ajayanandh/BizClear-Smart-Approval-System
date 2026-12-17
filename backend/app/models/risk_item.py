from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from app.database import Base


class RiskItem(Base):
    """
    Compliance risk items detected for a specific business.
    Persisted for tracking (acknowledge / resolve workflow).
    """
    __tablename__ = "risk_items"

    id = Column(Integer, primary_key=True, index=True)

    business_id = Column(Integer, ForeignKey("businesses.id"), nullable=False, index=True)

    # Risk identity
    risk_type = Column(String, nullable=False)
    # MISSING_APPROVAL | OVERDUE_RENEWAL | EXPIRING_SOON | BLOCKED_DEPENDENCY
    # REGULATORY_CHANGE_IMPACT | MISSING_DOCUMENT | OVERDUE_DUE
    title = Column(String, nullable=False)
    reason = Column(Text, nullable=False)
    evidence = Column(Text, nullable=True)   # JSON with source references

    severity = Column(String, nullable=False, default="MEDIUM")
    # CRITICAL | HIGH | MEDIUM | LOW

    required_action = Column(Text, nullable=True)

    # Optional links to existing records
    approval_requirement_id = Column(Integer, ForeignKey("approval_requirements.id"), nullable=True)
    regulatory_change_id = Column(Integer, ForeignKey("regulatory_changes.id"), nullable=True)

    # Tracking
    status = Column(String, nullable=False, default="OPEN")
    # OPEN | ACKNOWLEDGED | RESOLVED
    resolved_at = Column(DateTime, nullable=True)
    resolution_note = Column(Text, nullable=True)

    detected_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc),
                        onupdate=lambda: datetime.now(timezone.utc))

    # Prevent duplicate risk entries of same type for same approval
    risk_key = Column(String, nullable=True, index=True)
    # Composite key: "{business_id}_{risk_type}_{approval_requirement_id or title_hash}"
