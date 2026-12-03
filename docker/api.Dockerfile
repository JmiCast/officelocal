# Runs the API (worker/) locally with wrangler, and deploys it.
# workerd, the Workers runtime, needs the system's CA certificates.
FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV WRANGLER_SEND_METRICS=false
