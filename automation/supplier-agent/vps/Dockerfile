FROM mcr.microsoft.com/playwright:v1.65.1-noble
USER root
RUN apt-get update && apt-get install -y --no-install-recommends x11vnc xauth xvfb util-linux \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY src ./src
COPY vps ./vps
RUN sed -i 's/\r$//' /app/vps/entrypoint.sh && chmod 755 /app/vps/entrypoint.sh
ENV DISPLAY=:99 HOME=/tmp/home PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
USER pwuser
ENTRYPOINT ["/app/vps/entrypoint.sh"]
