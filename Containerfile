# x-space benchmark container — pinned, reproducible environment for apples-to-apples
# LLM / quant evaluation. Every tool, browser, MCP server, and starter dependency
# is version-locked at build time.
FROM node:24-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PI_OFFLINE=1 \
    IMPECCABLE_BIN=/usr/local/bin/impeccable-engine \
    npm_config_update_notifier=false

RUN apt-get update && apt-get install -y --no-install-recommends \
      git \
      curl \
      ca-certificates \
      tini \
      python3 \
      jq \
      file \
      unzip \
      procps \
      ripgrep \
      fonts-liberation \
      fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# Pinned Pi coding agent, official Svelte MCP server, and LSP servers
ARG PI_VERSION=1.10.0
ARG SVELTE_MCP_VERSION=0.1.31
ARG VTSLS_VERSION=0.3.0
ARG SVELTE_LS_VERSION=0.19.3
RUN npm install -g \
      @earendil-works/pi-coding-agent@${PI_VERSION} \
      @sveltejs/mcp@${SVELTE_MCP_VERSION} \
      @vtsls/language-server@${VTSLS_VERSION} \
      svelte-language-server@${SVELTE_LS_VERSION} \
    && pi --version \
    && command -v svelte-mcp \
    && command -v vtsls \
    && command -v svelteserver

# Pre-install locked starter dependencies and version-matched Playwright Chromium
WORKDIR /opt/starter-deps
COPY starter/package.json starter/package-lock.json ./
RUN apt-get update \
    && npm ci \
    && ./node_modules/.bin/playwright install --with-deps chromium \
    && rm -rf /var/lib/apt/lists/* \
    && chmod -R a+rX /opt/starter-deps /ms-playwright

RUN CHROME_BIN="$(ls /ms-playwright/chromium-*/chrome-linux*/chrome | head -n 1)" \
    && ln -sf "$CHROME_BIN" /usr/local/bin/chromium-playwright
ENV IMPECCABLE_BROWSER=/usr/local/bin/chromium-playwright

# Bake repo-local Pi config, skills, prompts, and loop-guard into the image
COPY pi-config/ /opt/pi-config/
RUN chmod -R a+rX /opt/pi-config \
    && chmod +x /opt/pi-config/skills/impeccable/scripts/impeccable

# Pre-download and SHA256-verify the pinned Impeccable engine binary at build time
RUN IMPECCABLE_HOME=/opt/impeccable \
    IMPECCABLE_BIN="" \
    /opt/pi-config/skills/impeccable/scripts/impeccable engine-probe \
    && VERSION="$(tr -d ' \t\r\n' < /opt/pi-config/skills/impeccable/scripts/VERSION)" \
    && cp "/opt/impeccable/bin/${VERSION}/impeccable" /usr/local/bin/impeccable-engine \
    && chmod 0755 /usr/local/bin/impeccable-engine \
    && rm -rf /opt/impeccable \
    && /opt/pi-config/skills/impeccable/scripts/impeccable engine-probe

# Bake clean starter template, docs, and evidence scripts so run-bench.sh works standalone
COPY starter/ /opt/starter/
COPY docs/ /opt/docs/
COPY scripts/ /opt/bench-scripts/
RUN rm -rf \
      /opt/starter/node_modules \
      /opt/starter/.svelte-kit \
      /opt/starter/build \
      /opt/starter/test-results \
      /opt/starter/playwright-report \
      /opt/starter/.impeccable \
      /opt/starter/static/version.json \
      /opt/docs/RUNNING.md \
      /opt/docs/RUN-ANATOMY.md \
      /opt/docs/VERSIONING.md \
      /opt/docs/HARNESS-POLICY.md \
      /opt/docs/VAST.md \
    && (rmdir /opt/starter/static 2>/dev/null || true) \
    && chmod -R a+rX /opt/starter /opt/docs /opt/bench-scripts \
    && chmod +x /opt/bench-scripts/collect-evidence.sh /opt/bench-scripts/run-bench.sh /opt/bench-scripts/run-milestone.sh /opt/bench-scripts/run-with-watchdog.mjs /opt/bench-scripts/run-probes.sh /opt/bench-scripts/check-test-determinism.mjs /opt/bench-scripts/check-arch-boundaries.mjs /opt/bench-scripts/check-ratchet.mjs /opt/bench-scripts/probe-runtime-ux.mjs /opt/bench-scripts/collect-garden.mjs /opt/bench-scripts/consolidate-blockers.mjs /opt/bench-scripts/capture_screenshots.mjs /opt/bench-scripts/run-vast-suite.py \
    && ln -sf /opt/bench-scripts/check-test-determinism.mjs /usr/local/bin/check-test-determinism.mjs \
    && ln -sf /opt/bench-scripts/check-arch-boundaries.mjs /usr/local/bin/check-arch-boundaries.mjs \
    && ln -sf /opt/bench-scripts/check-ratchet.mjs /usr/local/bin/check-ratchet.mjs \
    && ln -sf /opt/bench-scripts/probe-runtime-ux.mjs /usr/local/bin/probe-runtime-ux.mjs \
    && ln -sf /opt/bench-scripts/collect-garden.mjs /usr/local/bin/collect-garden.mjs \
    && ln -sf /opt/bench-scripts/consolidate-blockers.mjs /usr/local/bin/consolidate-blockers.mjs \
    && ln -sf /opt/bench-scripts/capture_screenshots.mjs /usr/local/bin/capture_screenshots.mjs \
    && ln -sf /opt/bench-scripts/run-probes.sh /usr/local/bin/run-probes.sh \
    && ln -sf /opt/bench-scripts/run-milestone.sh /usr/local/bin/run-milestone.sh \
    && ln -sf /opt/bench-scripts/run-with-watchdog.mjs /usr/local/bin/run-with-watchdog.mjs

ENV HARNESS_SCRIPTS=/opt/bench-scripts \
    PATH="/opt/bench-scripts:${PATH}"

# Traceability labels placed at the end so commit-SHA updates never bust the Chromium cache
ARG BENCH_VERSION=v4
ARG HARNESS_SHA=uncommitted
RUN printf '{"benchVersion":"%s","imageRevision":"%s","variant":"standard"}\n' "${BENCH_VERSION}" "${HARNESS_SHA}" > /opt/bench-image-meta.json
LABEL org.opencontainers.image.title="x-space" \
      org.opencontainers.image.version="${BENCH_VERSION}" \
      org.opencontainers.image.revision="${HARNESS_SHA}"

WORKDIR /workspace
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["bash"]
