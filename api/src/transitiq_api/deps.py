"""Shared request plumbing: app state, the API-key / rate-limit dependency, errors."""

from __future__ import annotations

from fastapi import HTTPException, Request, Response, Security
from fastapi.security import APIKeyHeader

from transitiq_api.security import Client

api_key_header = APIKeyHeader(
    name="X-API-Key",
    auto_error=False,
    description="Optional. Without a key: a low per-IP limit. Ask the maintainer for a key.",
)


def state(request: Request):
    return request.app.state.tiq


def db(request: Request):
    d = state(request).db
    if d is None:
        raise HTTPException(503, "database not configured (TRANSITIQ_API_DATABASE_URL)")
    return d


def planner(request: Request):
    p = state(request).planner
    if p is None:
        raise HTTPException(503, "no model loaded; run `transitiq-ml export` (TRANSITIQ_MODEL_DIR)")
    return p


def client_ip(request: Request, hops: int) -> str:
    """The caller's address. Behind `hops` proxies, the entry the nearest of them appended to
    X-Forwarded-For; entries further left are written by the client and could be faked."""
    if hops > 0:
        chain = [x.strip() for x in request.headers.get("x-forwarded-for", "").split(",")]
        chain = [x for x in chain if x]
        if len(chain) >= hops:
            return chain[-hops]
    return request.client.host if request.client else "unknown"


async def client(
    request: Request, response: Response, api_key: str | None = Security(api_key_header)
) -> Client:
    """Identify the caller and apply its rate limit; sets X-RateLimit-* headers."""
    s = state(request)
    if api_key:
        if s.keys is None:
            raise HTTPException(503, "API keys need the database")
        found = await s.keys.lookup(api_key)
        if found is None:
            raise HTTPException(401, "unknown or revoked API key")
        who = found
    else:
        ip = client_ip(request, s.settings.proxy_hops)
        who = Client(f"ip:{ip}", "anonymous", s.settings.anon_rate_per_minute, False)
    allowed, remaining, retry = s.limiter.check(who.id, who.rate_per_minute)
    if not allowed:
        raise HTTPException(
            429,
            f"rate limit of {who.rate_per_minute} requests per minute exceeded",
            headers={"Retry-After": str(retry), "X-RateLimit-Limit": str(who.rate_per_minute)},
        )
    response.headers["X-RateLimit-Limit"] = str(who.rate_per_minute)
    response.headers["X-RateLimit-Remaining"] = str(remaining)
    request.state.client_id = who.id if who.keyed else "anonymous"
    return who
