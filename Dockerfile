# The web app is built with Node and served by the Python API. See docs/self-hosting.md.
# What it makes is the same for every kind of processor, so it runs on the building machine's own.
FROM --platform=$BUILDPLATFORM node:24.24-trixie-slim AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
# The docs page in the app is made from these.
COPY docs/ /src/docs/
RUN VITE_DATA_SOURCE=http npm run build

FROM python:3.13-slim-trixie
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DATA_DIR=/data
COPY api/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && rm /tmp/requirements.txt
# The API reads ../contracts and serves ../web/dist, so the folders keep the repo's shape.
COPY api/*.py /app/api/
COPY contracts/ /app/contracts/
COPY --from=web /src/web/dist /app/web/dist
# Readable by whichever user runs it, however strict the checkout's permissions were.
RUN chmod -R a+rX /app && mkdir /data && chown 1000:1000 /data
# Not root. compose.yaml can change the user with PUID and PGID.
USER 1000:1000
WORKDIR /app/api
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8787/api/health', timeout=4)"]
# No list of requests: their addresses can hold class names. One worker: the API takes turns on the database with a lock inside its own process.
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8787", "--workers", "1", "--no-access-log"]
