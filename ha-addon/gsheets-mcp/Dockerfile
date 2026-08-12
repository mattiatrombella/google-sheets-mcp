# Home Assistant add-on for gsheets-mcp.
#
# Builds from the public repository so this add-on folder stays tiny and always
# tracks the published source. Override GSHEETS_REF to pin a tag/branch/commit.

ARG BUILD_FROM=node:20-alpine
FROM ${BUILD_FROM} AS build
RUN apk add --no-cache git
WORKDIR /src
ARG GSHEETS_REF=main
RUN git clone --depth 1 --branch "${GSHEETS_REF}" \
      https://github.com/mattiatrombella/google-sheets-mcp.git . \
 && npm ci \
 && npm run build \
 && npm prune --omit=dev

FROM ${BUILD_FROM}
RUN apk add --no-cache jq
WORKDIR /app
COPY --from=build /src/dist ./dist
COPY --from=build /src/node_modules ./node_modules
COPY --from=build /src/package.json ./package.json
COPY run.sh /run.sh
RUN chmod +x /run.sh
CMD [ "/run.sh" ]
