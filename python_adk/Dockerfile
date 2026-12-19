# SwasthLens Python ADK Cloud Run Container (scales to zero, non-root runtime)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080 \
    GOOGLE_GENAI_USE_VERTEXAI=TRUE \
    GOOGLE_CLOUD_LOCATION=asia-south1

WORKDIR /app

# Create unprivileged runtime user (least-privilege container guardrail)
RUN groupadd --system swasth && useradd --system --gid swasth --create-home swasth

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY swasthlens_agent ./swasthlens_agent

USER swasth

EXPOSE 8080

# Launch Google ADK FastAPI server bound to Cloud Run $PORT
CMD ["sh", "-c", "adk api_server --host=0.0.0.0 --port=${PORT} ."]
