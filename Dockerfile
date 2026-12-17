# ==============================================================================
# Dockerfile de Producción — Traccar Server (Java 21 + Frontend Web + JRE jlink)
#
# Diseñado para integrarse directamente con Dokploy (Service: Application):
#   - Provider: Github (Enable Submodules: OFF)
#   - Build Path: /
#   - Build Type: Dockerfile
#   - Docker File: Dockerfile
# ==============================================================================

# ------------------------------------------------------------------------------
# Etapa 1: Compilar Backend Java 21 con caché de dependencias Gradle
# ------------------------------------------------------------------------------
FROM eclipse-temurin:21-jdk AS build-backend
WORKDIR /workspace

# Copiar primero archivos de definición Gradle para aprovechar caché de capas Docker
COPY gradlew settings.gradle build.gradle openapi.yaml ./
COPY gradle ./gradle
RUN chmod +x gradlew && ./gradlew dependencies --no-daemon || true

# Copiar código fuente (incluye definiciones Protobuf en src/main/proto) y compilar
COPY src ./src
RUN ./gradlew assemble --no-daemon

# ------------------------------------------------------------------------------
# Etapa 2: Preparar y compilar el Frontend Web (traccar-web)
# Soporta Build-time Arguments en Dokploy si algún día usas tu propio fork web
# ------------------------------------------------------------------------------
FROM node:22-alpine AS build-frontend
ARG TRACCAR_WEB_REPO=https://github.com/traccar/traccar-web.git
ARG TRACCAR_WEB_BRANCH=master

RUN apk add --no-cache git
WORKDIR /web

# Si la carpeta traccar-web del repo contiene código propio, lo usa;
# si está vacía (submódulo no clonado en Dokploy), descarga traccar-web oficial.
COPY traccar-web /tmp/local-web
RUN if [ -f /tmp/local-web/package.json ]; then \
        cp -r /tmp/local-web/. /web/; \
    else \
        git clone --depth 1 --branch "${TRACCAR_WEB_BRANCH}" "${TRACCAR_WEB_REPO}" /web; \
    fi \
    && rm -rf /tmp/local-web

RUN npm ci && npm run build

# ------------------------------------------------------------------------------
# Etapa 3: Generar JRE minimalista optimizado para producción con jlink
# ------------------------------------------------------------------------------
FROM eclipse-temurin:21-jdk AS build-jre
RUN jlink \
    --add-modules java.se,jdk.charsets,jdk.crypto.ec,jdk.net,jdk.unsupported \
    --strip-debug \
    --no-header-files \
    --no-man-pages \
    --compress=zip-6 \
    --output /jre

# ------------------------------------------------------------------------------
# Etapa 4: Imagen Final de Producción Ligera y Segura
# ------------------------------------------------------------------------------
FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    wget \
    tzdata \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/traccar

# Copiar runtime JRE a medida
COPY --from=build-jre /jre /opt/traccar/jre

# Copiar servidor compilado, librerías, esquemas Liquibase, plantillas y config base
COPY --from=build-backend /workspace/target/tracker-server.jar /opt/traccar/tracker-server.jar
COPY --from=build-backend /workspace/target/lib /opt/traccar/lib
COPY schema /opt/traccar/schema
COPY templates /opt/traccar/templates
COPY setup/traccar.xml /opt/traccar/conf/traccar.xml

# Copiar aplicación web compilada y archivos de idioma
COPY --from=build-frontend /web/build /opt/traccar/web
COPY --from=build-frontend /web/src/resources/l10n /opt/traccar/templates/translations

# Crear directorios para volúmenes persistentes en producción
RUN mkdir -p /opt/traccar/data /opt/traccar/logs /opt/traccar/media /opt/traccar/override

# Configuración por defecto lista para el panel "Environment" de Dokploy:
# - CONFIG_USE_ENVIRONMENT_VARIABLES=true permite controlar BD, puertos y opciones desde Dokploy
# - JAVA_OPTS permite ajustar memoria RAM en producción desde Dokploy (ej: "-Xms256m -Xmx1024m")
ENV CONFIG_USE_ENVIRONMENT_VARIABLES=true \
    WEB_PORT=8082 \
    MEDIA_PATH=/opt/traccar/media \
    WEB_OVERRIDE=/opt/traccar/override \
    JAVA_OPTS="-Xms256m -Xmx1024m"

EXPOSE 8082

# Healthcheck integrado para despliegues sin caída (Zero-Downtime) en Dokploy Application
HEALTHCHECK --interval=1m --timeout=5s --start-period=1m --retries=3 \
    CMD wget -q --spider "http://localhost:${WEB_PORT:-8082}/api/health" || exit 1

# Arranca Traccar respetando JAVA_OPTS y cerrando limpio ante falta de memoria
ENTRYPOINT ["sh", "-c", "exec /opt/traccar/jre/bin/java ${JAVA_OPTS} -XX:+ExitOnOutOfMemoryError -jar tracker-server.jar conf/traccar.xml"]
