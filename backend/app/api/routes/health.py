from fastapi import APIRouter

router = APIRouter()


@router.get("/health")
def health_check():
    """
    Simple liveness check used by the frontend dashboard to confirm
    it can reach the backend.
    """
    return {"status": "ok", "service": "hinglish-caption-backend"}
