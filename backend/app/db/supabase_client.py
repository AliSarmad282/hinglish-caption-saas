from functools import lru_cache

from supabase import create_client, Client

from app.core.config import settings


@lru_cache
def get_supabase() -> Client | None:
    """
    Returns a cached Supabase client, or None if credentials are not
    configured yet. Callers should handle the None case gracefully
    during early development / before .env is filled in.
    """
    if not settings.supabase_url or not settings.supabase_service_role_key:
        return None

    return create_client(settings.supabase_url, settings.supabase_service_role_key)
