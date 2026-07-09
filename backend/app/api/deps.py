from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from app.db.supabase_client import get_supabase

bearer_scheme = HTTPBearer(auto_error=False)


class CurrentUser(BaseModel):
    id: str
    email: str | None = None


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> CurrentUser:
    """
    Verifies the Supabase-issued access token sent as
    `Authorization: Bearer <token>` and returns the calling user.

    Delegates verification to Supabase itself (via the service-role
    client's auth.get_user call) rather than decoding the JWT locally.
    This is more robust to Supabase's key rotation/migration (legacy
    shared secret vs newer signing keys) -- whatever Supabase currently
    uses to sign tokens, this always matches it, since Supabase is the
    one checking.

    Raises 401 if the token is missing, expired, or invalid.
    """
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer token",
        )

    supabase = get_supabase()
    if supabase is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Server is missing Supabase configuration",
        )

    try:
        response = supabase.auth.get_user(credentials.credentials)
    except Exception as exc:  # noqa: BLE001 -- any failure here means "not a valid session"
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        ) from exc

    user = response.user if response else None
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )

    return CurrentUser(id=user.id, email=user.email)
