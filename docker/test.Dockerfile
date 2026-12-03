# Playwright runner. The image tag must match the @playwright/test version
# pinned in tests/package.json.
FROM mcr.microsoft.com/playwright:v1.65.2-noble

WORKDIR /repo/tests

# Dependencies are installed at run time into the named volume mounted on
# node_modules (see compose.yaml), so the image itself stays generic.
COPY test-entrypoint.sh /usr/local/bin/test-entrypoint
ENTRYPOINT ["test-entrypoint"]
CMD ["npx", "playwright", "test"]
