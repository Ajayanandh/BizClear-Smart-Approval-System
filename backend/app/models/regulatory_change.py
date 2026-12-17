from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text
from app.database import Base


class RegulatoryChange(Base):
    """
    Tracks verified regulatory source changes and their business impact.
    data_label distinguishes VERIFIED changes from [TEST_SEED] demonstration data.
    """
    __tablename__ = "regulatory_changes"

    id = Column(Integer, primary_key=True, index=True)

    # Source / Authority
    source_name = Column(String, nullable=False)         # e.g. "TNPCB OCMMS"
    authority = Column(String, nullable=False)            # e.g. "Tamil Nadu Pollution Control Board"
    jurisdiction = Column(String, nullable=False, default="State")  # Central / State / Local
    source_url = Column(String, nullable=True)

    # Change description
    change_type = Column(String, nullable=False, default="Amendment")
    # Amendment | New Notification | Fee Revision | Deadline Change | Procedure Change
    title = Column(String, nullable=False)
    description = Column(Text, nullable=False)
    affected_sectors = Column(Text, nullable=True)       # JSON list of sectors
    affected_approvals = Column(Text, nullable=True)     # JSON list of approval names
    required_action = Column(Text, nullable=True)        # What businesses must do

    # Evidence
    evidence_url = Column(String, nullable=True)         # Official notification URL
    notification_number = Column(String, nullable=True)  # Official Gazette / Notification #
    effective_date = Column(String, nullable=True)       # ISO date string

    # Data quality
    data_label = Column(String, nullable=False, default="[TEST_SEED]")
    # "[TEST_SEED]" = demo/seed data | "VERIFIED" = confirmed regulatory change
    severity = Column(String, nullable=False, default="MEDIUM")
    # CRITICAL | HIGH | MEDIUM | LOW

    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    created_by = Column(String, nullable=True)   # officer username
    active = Column(Boolean, nullable=False, default=True)
