# MLflow behind the ChatFAQ login gate (see gate.py).
FROM python:3.14-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    MLFLOW_DISABLE_AGENT_HINT=1

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY gate.py .
RUN useradd --create-home mlflow
USER mlflow

EXPOSE 5000
CMD ["python", "gate.py"]
