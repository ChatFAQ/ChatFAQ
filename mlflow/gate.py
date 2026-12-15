"""Serve MLflow under ``/mlflow/`` behind the ChatFAQ login.

MLflow has no login of its own, so this process sits in front of it:

* it runs ``mlflow server`` on localhost and exits if MLflow dies, so the
  platform restarts the whole component;
* every request must carry a ChatFAQ login: the ChatFAQ admin's ``token``
  cookie or Django's ``sessionid`` cookie (people), or an ``Authorization``
  header (the FSM's ChatFAQ token, or ``MLFLOW_GATE_TOKEN`` for the ChatFAQ
  backend). Logins are checked against the backend's ``/back/api/people/``
  and accepted ones are cached briefly;
* it forwards the request to MLflow without the credentials.

Environment:

``MLFLOW_DATABASE_URL``
    PostgreSQL URL of MLflow's own database (``postgres://`` is accepted).
``CHATFAQ_AUTH_URL``
    Internal URL of the backend's current-user endpoint.
``MLFLOW_GATE_TOKEN``
    Shared secret for the ChatFAQ backend, which has no token of its own.
``CHATFAQ_LOGIN_URL``
    Where browsers without a valid session are sent (default ``/login``).
"""

import asyncio
import hashlib
import hmac
import logging
import os
import subprocess
import sys
import time
from contextlib import asynccontextmanager
from urllib.parse import unquote, urlsplit

import httpx
import uvicorn
from starlette.applications import Starlette
from starlette.background import BackgroundTask
from starlette.requests import Request
from starlette.responses import PlainTextResponse, RedirectResponse, StreamingResponse
from starlette.routing import Route

logger = logging.getLogger("mlflow-gate")

PREFIX = "/mlflow"
UPSTREAM = "http://127.0.0.1:5001"
# Reachable without login: the platform's health check and MLflow's own probe.
PUBLIC_PATHS = {f"{PREFIX}/health", f"{PREFIX}/version"}
# Credentials stop here; hop-by-hop headers never cross a proxy.
DROPPED_REQUEST_HEADERS = {
    "authorization", "cookie", "host", "origin", "referer", "content-length",
    "connection", "keep-alive", "proxy-authorization", "te", "trailer",
    "transfer-encoding", "upgrade",
}
DROPPED_RESPONSE_HEADERS = {
    "connection", "keep-alive", "te", "trailer", "transfer-encoding", "upgrade",
}
UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
CACHE_SECONDS = 60

_accepted: dict[str, float] = {}  # sha256(token) -> monotonic expiry


def database_uri() -> str:
    """SQLAlchemy needs an explicit driver; the platform gives ``postgres://``."""
    url = os.environ["MLFLOW_DATABASE_URL"]
    for scheme in ("postgres://", "postgresql://"):
        if url.startswith(scheme):
            return "postgresql+psycopg://" + url[len(scheme):]
    return url


async def chatfaq_accepts(client: httpx.AsyncClient, token: str = "", session: str = "") -> bool:
    """Ask the backend whether this knox token or Django session is a logged-in user."""
    credential = f"token:{token}" if token else f"session:{session}"
    key = hashlib.sha256(credential.encode()).hexdigest()
    now = time.monotonic()
    if _accepted.get(key, 0) > now:
        return True
    headers = {"Authorization": f"Token {token}"} if token else {"Cookie": f"sessionid={session}"}
    try:
        response = await client.get(os.environ["CHATFAQ_AUTH_URL"], headers=headers, timeout=5)
        accepted = response.status_code == 200 and response.json().get("is_authenticated") is True
    except (httpx.HTTPError, ValueError, AttributeError):
        return False
    if accepted:
        if len(_accepted) > 10_000:
            _accepted.clear()
        _accepted[key] = now + CACHE_SECONDS
    return accepted


async def authorized(request: Request) -> bool:
    """Header tokens for programs, the admin's login cookies for people."""
    client = request.app.state.client
    scheme, _, header_token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() in ("bearer", "token") and header_token:
        gate_token = os.getenv("MLFLOW_GATE_TOKEN", "")
        if gate_token and hmac.compare_digest(header_token.encode(), gate_token.encode()):
            return True
        return await chatfaq_accepts(client, token=header_token)

    cookie_token = unquote(request.cookies.get("token", "")).strip('"')
    session = request.cookies.get("sessionid", "")
    if not cookie_token and not session:
        return False
    if request.method in UNSAFE_METHODS:
        # Cookies ride along on cross-site requests; only same-site pages may write.
        origin = request.headers.get("origin")
        if origin and urlsplit(origin).netloc != request.headers.get("host"):
            return False
    if cookie_token and await chatfaq_accepts(client, token=cookie_token):
        return True
    return bool(session) and await chatfaq_accepts(client, session=session)


async def proxy(request: Request):
    """Forward an authorized request to MLflow and stream the answer back."""
    path = request.url.path
    if path not in PUBLIC_PATHS and not await authorized(request):
        if request.method == "GET" and "text/html" in request.headers.get("accept", ""):
            return RedirectResponse(os.getenv("CHATFAQ_LOGIN_URL", "/login"))
        return PlainTextResponse("Unauthorized", status_code=401)

    client: httpx.AsyncClient = request.app.state.client
    headers = [
        (name, value)
        for name, value in request.headers.items()
        if name.lower() not in DROPPED_REQUEST_HEADERS
    ]
    query = request.url.query
    upstream = client.build_request(
        request.method,
        f"{UPSTREAM}{path}{'?' + query if query else ''}",
        headers=headers,
        content=await request.body(),
    )
    response = await client.send(upstream, stream=True)
    return StreamingResponse(
        response.aiter_raw(),
        status_code=response.status_code,
        headers={
            name: value
            for name, value in response.headers.items()
            if name.lower() not in DROPPED_RESPONSE_HEADERS
        },
        background=BackgroundTask(response.aclose),
    )


async def _watch(server: subprocess.Popen) -> None:
    """Stop the gate when MLflow stops, so the platform restarts both."""
    while server.poll() is None:
        await asyncio.sleep(2)
    logger.error("MLflow server exited with code %s", server.returncode)
    os._exit(1)


def make_app(server: subprocess.Popen | None) -> Starlette:
    """The gate application; ``server`` is watched when given."""

    @asynccontextmanager
    async def lifespan(app: Starlette):
        app.state.client = httpx.AsyncClient(timeout=httpx.Timeout(300, connect=5))
        watcher = asyncio.create_task(_watch(server)) if server else None
        try:
            yield
        finally:
            if watcher:
                watcher.cancel()
            await app.state.client.aclose()

    methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
    return Starlette(
        routes=[
            Route(PREFIX, lambda _: RedirectResponse(f"{PREFIX}/"), methods=["GET"]),
            Route(PREFIX + "/{path:path}", proxy, methods=methods),
        ],
        lifespan=lifespan,
    )


def main() -> None:
    """Migrate the schema, start MLflow on localhost, then serve the gate."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # one line per proxied request
    uri = database_uri()
    mlflow = [sys.executable, "-m", "mlflow"]
    # Creates the tables on an empty database and upgrades them otherwise.
    subprocess.run([*mlflow, "db", "upgrade", uri], check=True)
    server = subprocess.Popen([
        *mlflow, "server",
        "--host", "127.0.0.1",
        "--port", "5001",
        "--workers", os.getenv("MLFLOW_WORKERS", "2"),
        "--backend-store-uri", uri,
        "--static-prefix", PREFIX,
        # Traces and datasets live in PostgreSQL; nothing is meant to be stored
        # as an artifact, so the container's disk is fine for leftovers.
        "--artifacts-destination", os.getenv("MLFLOW_ARTIFACTS_DESTINATION", "/tmp/mlflow-artifacts"),
    ])
    uvicorn.run(
        make_app(server),
        host="0.0.0.0",
        port=int(os.getenv("PORT", "5000")),
        proxy_headers=True,
        forwarded_allow_ips="*",
    )


if __name__ == "__main__":
    main()
