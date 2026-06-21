from fastapi import APIRouter

from marketmind_api.schemas.dashboard import DashboardSummary
from marketmind_api.services.dashboard import build_dashboard_summary

router = APIRouter(tags=["dashboard"])


@router.get("/summary", response_model=DashboardSummary)
def dashboard_summary() -> DashboardSummary:
    return build_dashboard_summary()
