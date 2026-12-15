# MLflow

Traces, user feedback and evaluation datasets for the ActiveSeed chatbot,
served at `https://<chatfaq domain>/mlflow/`.

- **Who writes to it:** the ActiveSeed FSM (`activeseed-fsm`) sends one trace
  per conversation turn, when `ACTIVESEED_TRACING=on` for its environment.
  The backend attaches widget feedback to the conversation's latest turn
  (`back/apps/broker/feedback_tracing.py`).
- **Storage:** MLflow's own database (`mlflow`) in the app's PostgreSQL
  cluster. Traces and datasets are stored there; the container keeps nothing
  that matters.
- **Login:** MLflow has no login, so `gate.py` sits in front of it and
  requires a ChatFAQ login: the admin's `token` cookie or Django's `sessionid`
  for people, a ChatFAQ token (the FSM's) or `MLFLOW_GATE_TOKEN` (the backend)
  for programs. Without a login, browsers are sent to `/login`.

## Configuration

| Variable | Set to |
|---|---|
| `MLFLOW_DATABASE_URL` | MLflow's PostgreSQL database |
| `CHATFAQ_AUTH_URL` | `<backend internal URL>/back/api/people/` |
| `MLFLOW_GATE_TOKEN` | Secret shared with the backend's `MLFLOW_TRACKING_TOKEN` |

`MLFLOW_GATE_TOKEN` must be created as a secret in Kerfufoo for every
environment (any long random string).

## Local run

```bash
pip install -r requirements.txt
MLFLOW_DATABASE_URL=postgres://... CHATFAQ_AUTH_URL=http://localhost:8000/back/api/people/ \
MLFLOW_GATE_TOKEN=dev PORT=5000 python gate.py
```
