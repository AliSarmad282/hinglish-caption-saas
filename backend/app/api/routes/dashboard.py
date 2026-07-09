from fastapi import APIRouter, Depends

from app.api.deps import CurrentUser, get_current_user
from app.db.supabase_client import get_supabase

router = APIRouter()


@router.get("/dashboard/summary")
def dashboard_summary(current_user: CurrentUser = Depends(get_current_user)):
    """
    Returns a summary for the logged-in user, identified via their
    Supabase access token. Requires a valid `Authorization: Bearer`
    header -- unauthenticated requests get a 401.

    Once the `videos` table is wired up (Milestone 3+), this will
    return real project counts and statuses scoped to current_user.id.
    """
    supabase = get_supabase()
    return {
        "user_id": current_user.id,
        "database_connected": supabase is not None,
        "total_projects": 0,
        "projects": [],
    }
