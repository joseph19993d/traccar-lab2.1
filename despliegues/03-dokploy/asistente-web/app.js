(function () {
  "use strict";

  const STORAGE_KEY = "traccar_dokploy_wizard_v3";
  const PREV_STORAGE_KEY = "traccar_dokploy_wizard_v2";

  // Puertos que YA usa la Plataforma #1 en el VPS Contabo y puertos reservados del sistema
  const INSTANCE1_WEB_PORT = 8082;
  const SYSTEM_RESERVED_PORTS = new Set([22, 80, 443, 2375, 2376, 3306, 5432, 6379]);

  // Catálogo base de protocolos de guia-vps-y-segunda-instancia.md
  const DEFAULT_PROTOCOLS = [
    { id: "GPS103", name: "Coban / GPS103", internal: 5001, transport: "both", enabled: true, common: true },
    { id: "TK103", name: "TK103", internal: 5002, transport: "both", enabled: true, common: false },
    { id: "GL200", name: "Queclink GL200 / GV300", internal: 5004, transport: "both", enabled: true, common: true },
    { id: "SUNTECH", name: "Suntech", internal: 5011, transport: "tcp", enabled: true, common: false },
    { id: "H02", name: "Sinotrack H02 / ST-901", internal: 5013, transport: "both", enabled: true, common: true },
    { id: "MEITRACK", name: "Meitrack", internal: 5020, transport: "tcp", enabled: true, common: false },
    { id: "GT06", name: "Concox / Jimi GT06", internal: 5023, transport: "tcp", enabled: true, common: true },
    { id: "TELTONIKA", name: "Teltonika (FMB920, FMC130...)", internal: 5027, transport: "both", enabled: true, common: true },
    { id: "OSMAND", name: "App Traccar Client / OsmAnd", internal: 5055, transport: "tcp", enabled: true, common: true, isHttpApp: true },
    { id: "WATCH", name: "Watch (Relojes GPS)", internal: 5093, transport: "tcp", enabled: true, common: false },
    { id: "JT808", name: "JT808", internal: 5130, transport: "tcp", enabled: true, common: false },
    { id: "JT1078", name: "JT1078 (Video MDVR)", internal: 5263, transport: "tcp", enabled: true, common: false }
  ];

  function generateSafePassword(len = 20) {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let out = "Gps";
    for (let i = 0; i < len - 3; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  function calcPortOffset(n) {
    const num = parseInt(n, 10) || 2;
    if (num <= 1) return 0; // Instancia #1 usa 5000s nativos
    // #2 -> +1000 (6xxx), #3 -> +2000 (7xxx), #4 -> +4000 (9xxx, evita 8082..8099)
    return num <= 3 ? (num - 1) * 1000 : num * 1000;
  }

  function buildInitialProtocols(offset) {
    return DEFAULT_PROTOCOLS.map((p) => ({
      ...p,
      external: p.internal + offset
    }));
  }

  let state = {
    activeMode: "mototrack",
    // Pestaña principal: MotoTrack GPS (Opción A: 3 Servicios Separados / Opción B: Compose)
    mtArchMode: "option-a",
    mtProjectName: "MotoTrack GPS",
    mtVpsIp: "161.97.138.93",
    mtGithubAccount: "github 1",
    mtRepo: "traccar-lab2.1",
    mtBranch: "master",
    mtDomain: "gps.tudominio.com",
    mtUseHttps: true,
    mtDbServiceName: "mototrack-db",
    mtDbName: "mototrack",
    mtDbUser: "mototrack_user",
    mtDbPass: generateSafePassword(20),
    mtDbInternalUrl: "",
    mtBackendServiceName: "mototrack-backend",
    mtBackendInternalHost: "",
    mtFrontendServiceName: "mototrack-frontend",
    mtJwtSecret: generateSafePassword(44),
    mtJwtRefreshSecret: generateSafePassword(44),
    mtTraccarMode: "simulator",
    mtTraccarUrl: "http://161.97.138.93:8082",
    mtTraccarToken: "",
    mtSimAutoStart: false,
    mtCompletedSteps: {},
    instanceNum: 2,
    vpsIp: "161.97.138.93",
    dokployPort: 3000,
    projectName: "Plataforma GPS 2",
    serviceSlug: "traccar2",
    accessType: "ip", // 'ip' | 'domain'
    webHostPort: 8083,
    domainName: "",
    keepWebPortOpen: false,
    dbEngine: "postgres", // 'postgres' | 'mysql'
    dbServiceName: "traccar-db-2",
    dbName: "traccar2",
    dbUser: "traccar2",
    dbPassword: generateSafePassword(18),
    dbInternalHost: "",
    buildMode: "github-dockerfile", // 'github-dockerfile' | 'repo-inline' | 'official-image'
    repoUrl: "https://github.com/joseph19993d/traccar-lab2.1.git",
    repoBranch: "master",
    webRepoUrl: "https://github.com/traccar/traccar-web.git",
    composeServiceName: "traccar-gps-2",
    enableMcp: true,
    protocols: buildInitialProtocols(1000),
    completedSteps: {},
    // Pestaña dedicada GitHub + Dockerfile (Application con servicios separados)
    ghAppInstance: "2",
    ghAppAccount: "github 1",
    ghAppRepo: "traccar-lab2.1",
    ghAppBranch: "master",
    ghAppServiceName: "traccar-app-2",
    ghAppUrl: "http://161.97.138.93:8083",
    ghDbMode: "dokploy-service", // 'dokploy-service' | 'external-server' | 'shared-engine'
    ghAppDbEngine: "postgres",
    ghAppDbServiceName: "traccar-db-2",
    ghAppJavaRam: "-Xms256m -Xmx1024m",
    ghAppDbHost: "",
    ghAppDbPort: 5432,
    ghAppDbName: "traccar2",
    ghAppDbUser: "traccar2",
    ghAppDbPass: generateSafePassword(18),
    ghAppDbSsl: true,
    ghFrontendMode: "integrated-official", // 'integrated-official' | 'integrated-custom-repo' | 'separate-service'
    ghCustomWebRepo: "https://github.com/joseph19993d/traccar-web.git",
    ghCustomWebBranch: "master",
    ghFrontendOrigin: "https://panel-gps.tudominio.com",
    ghExtraServiceMode: "none", // 'none' | 'redis-forward' | 'webhook-forward'
    ghForwardTarget: "",
    // Otras pestañas
    inst1Domain: "gps1.tudominio.com",
    inst1Ip: "161.97.138.93",
    cicdTarget: "1",
    cicdGithubUser: "joseph19993d",
    cicdRepoName: "traccar-lab2.1"
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(PREV_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = { ...state, ...parsed };
        if (!Array.isArray(state.protocols) || state.protocols.length === 0) {
          state.protocols = buildInitialProtocols(calcPortOffset(state.instanceNum));
        }
        if (!state.mtCompletedSteps || typeof state.mtCompletedSteps !== "object") {
          state.mtCompletedSteps = {};
        }
      }
    } catch (_) {}
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sanitizeSlug(val) {
    return String(val || "traccar2")
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "") || "traccar2";
  }

  function showToast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg || "✅ Copiado al portapapeles";
    t.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.add("hidden"), 2300);
  }

  function copyText(text, label) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        showToast(`✅ ${label || "Copiado al portapapeles"}`);
      }).catch(() => fallbackCopy(text, label));
    } else {
      fallbackCopy(text, label);
    }
  }

  function fallbackCopy(text, label) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    showToast(`✅ ${label || "Copiado al portapapeles"}`);
  }

  function downloadFile(filename, content) {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function applyInstanceNumber(num) {
    const n = Math.max(2, parseInt(num, 10) || 2);
    const offset = calcPortOffset(n);
    state.instanceNum = n;
    state.projectName = `Plataforma GPS ${n}`;
    state.serviceSlug = `traccar${n}`;
    state.webHostPort = 8081 + n; // #2 -> 8083, #3 -> 8084
    state.dbServiceName = `traccar-db-${n}`;
    state.dbName = `traccar${n}`;
    state.dbUser = `traccar${n}`;
    state.composeServiceName = `traccar-gps-${n}`;
    state.protocols = state.protocols.map((p) => ({
      ...p,
      external: p.internal + offset
    }));
    syncInputsFromState();
    renderAll();
  }

  function syncInputsFromState() {
    // Pestaña MotoTrack GPS
    document.getElementById("mtProjectName").value = state.mtProjectName;
    document.getElementById("mtVpsIp").value = state.mtVpsIp;
    document.getElementById("mtGithubAccount").value = state.mtGithubAccount;
    document.getElementById("mtRepo").value = state.mtRepo;
    document.getElementById("mtBranch").value = state.mtBranch;
    document.getElementById("mtDomain").value = state.mtDomain;
    document.getElementById("mtUseHttps").checked = Boolean(state.mtUseHttps);
    document.getElementById("mtDbServiceName").value = state.mtDbServiceName;
    document.getElementById("mtDbName").value = state.mtDbName;
    document.getElementById("mtDbUser").value = state.mtDbUser;
    document.getElementById("mtDbPass").value = state.mtDbPass;
    document.getElementById("mtDbInternalUrl").value = state.mtDbInternalUrl;
    document.getElementById("mtBackendServiceName").value = state.mtBackendServiceName;
    document.getElementById("mtBackendInternalHost").value = state.mtBackendInternalHost;
    document.getElementById("mtFrontendServiceName").value = state.mtFrontendServiceName;
    document.getElementById("mtJwtSecret").value = state.mtJwtSecret;
    document.getElementById("mtJwtRefreshSecret").value = state.mtJwtRefreshSecret;
    document.getElementById("mtTraccarMode").value = state.mtTraccarMode;
    document.getElementById("mtTraccarUrl").value = state.mtTraccarUrl;
    document.getElementById("mtTraccarToken").value = state.mtTraccarToken;
    document.getElementById("mtSimAutoStart").checked = Boolean(state.mtSimAutoStart);

    const isMtOptA = state.mtArchMode === "option-a";
    document.querySelectorAll('input[name="mtArchMode"]').forEach((r) => {
      r.checked = r.value === state.mtArchMode;
    });
    document.getElementById("lblMtOptA").classList.toggle("selected", isMtOptA);
    document.getElementById("lblMtOptB").classList.toggle("selected", !isMtOptA);
    document.getElementById("boxMtBackendInternalHost").classList.toggle("hidden", !isMtOptA);
    document.getElementById("subcardMtFrontend").classList.toggle("hidden", !isMtOptA);

    document.getElementById("instanceNum").value = state.instanceNum;
    document.getElementById("vpsIp").value = state.vpsIp;
    document.getElementById("dokployPort").value = state.dokployPort;
    document.getElementById("projectName").value = state.projectName;
    document.getElementById("serviceSlug").value = state.serviceSlug;
    document.getElementById("webHostPort").value = state.webHostPort;
    document.getElementById("domainName").value = state.domainName;
    document.getElementById("keepWebPortOpen").checked = state.keepWebPortOpen;
    document.getElementById("dbEngine").value = state.dbEngine;
    document.getElementById("dbServiceName").value = state.dbServiceName;
    document.getElementById("dbName").value = state.dbName;
    document.getElementById("dbUser").value = state.dbUser;
    document.getElementById("dbPassword").value = state.dbPassword;
    document.getElementById("dbInternalHost").value = state.dbInternalHost;
    document.getElementById("repoUrl").value = state.repoUrl;
    document.getElementById("repoBranch").value = state.repoBranch;
    document.getElementById("webRepoUrl").value = state.webRepoUrl;
    document.getElementById("composeServiceName").value = state.composeServiceName;
    document.getElementById("enableMcp").checked = state.enableMcp;

    // Pestaña GitHub + Dockerfile
    document.getElementById("ghAppInstance").value = state.ghAppInstance;
    document.getElementById("ghAppAccount").value = state.ghAppAccount;
    document.getElementById("ghAppRepo").value = state.ghAppRepo;
    document.getElementById("ghAppBranch").value = state.ghAppBranch;
    document.getElementById("ghAppServiceName").value = state.ghAppServiceName;
    document.getElementById("ghAppUrl").value = state.ghAppUrl;
    document.getElementById("ghAppDbEngine").value = state.ghAppDbEngine;
    document.getElementById("ghAppDbServiceName").value = state.ghAppDbServiceName;
    document.getElementById("ghAppJavaRam").value = state.ghAppJavaRam;
    document.getElementById("ghAppDbHost").value = state.ghAppDbHost;
    document.getElementById("ghAppDbPort").value = state.ghAppDbPort;
    document.getElementById("ghAppDbName").value = state.ghAppDbName;
    document.getElementById("ghAppDbUser").value = state.ghAppDbUser;
    document.getElementById("ghAppDbPass").value = state.ghAppDbPass;
    document.getElementById("ghAppDbSsl").checked = Boolean(state.ghAppDbSsl);
    document.getElementById("ghFrontendMode").value = state.ghFrontendMode;
    document.getElementById("ghCustomWebRepo").value = state.ghCustomWebRepo;
    document.getElementById("ghCustomWebBranch").value = state.ghCustomWebBranch;
    document.getElementById("ghFrontendOrigin").value = state.ghFrontendOrigin;
    document.getElementById("ghExtraServiceMode").value = state.ghExtraServiceMode;
    document.getElementById("ghForwardTarget").value = state.ghForwardTarget;

    // Radios ghDbMode
    document.querySelectorAll('input[name="ghDbMode"]').forEach((r) => {
      r.checked = r.value === state.ghDbMode;
    });
    document.getElementById("lblGhDbDokploy").classList.toggle("selected", state.ghDbMode === "dokploy-service");
    document.getElementById("lblGhDbExternal").classList.toggle("selected", state.ghDbMode === "external-server");
    document.getElementById("lblGhDbShared").classList.toggle("selected", state.ghDbMode === "shared-engine");

    const isExtDb = state.ghDbMode === "external-server";
    document.getElementById("boxGhDbServiceName").classList.toggle("hidden", isExtDb);
    document.getElementById("boxGhDbPort").classList.toggle("hidden", !isExtDb);
    document.getElementById("boxGhDbSsl").classList.toggle("hidden", !isExtDb);
    document.getElementById("lblGhDbHost").textContent = isExtDb
      ? "IP o Dominio Externo del Servidor de BD"
      : state.ghDbMode === "shared-engine"
        ? "Internal Host del Postgres existente en Dokploy"
        : "Internal Host de la BD en Dokploy";
    document.getElementById("ghAppDbHost").placeholder = isExtDb
      ? "Ej: db.miempresa.com o 198.51.100.25"
      : "Ej: plataforma-gps-2-traccar-db-2-x9k2m1";

    // Visibilidad condicional Frontend y Servicios Extra
    document.getElementById("boxGhCustomWebRepo").classList.toggle("hidden", state.ghFrontendMode !== "integrated-custom-repo");
    document.getElementById("boxGhCustomWebBranch").classList.toggle("hidden", state.ghFrontendMode !== "integrated-custom-repo");
    document.getElementById("boxGhFrontendOrigin").classList.toggle("hidden", state.ghFrontendMode !== "separate-service");
    document.getElementById("boxGhForwardTarget").classList.toggle("hidden", state.ghExtraServiceMode === "none");
    if (state.ghExtraServiceMode === "redis-forward") {
      document.getElementById("lblGhForwardTarget").textContent = "URL del Servicio Redis aparte (ej: redis://mi-redis-dokploy:6379)";
      document.getElementById("ghForwardTarget").placeholder = "redis://plataforma-gps-redis-abc123:6379";
    } else if (state.ghExtraServiceMode === "webhook-forward") {
      document.getElementById("lblGhForwardTarget").textContent = "URL de tu Backend / API aparte para recibir posiciones GPS en vivo";
      document.getElementById("ghForwardTarget").placeholder = "https://api.miempresa.com/webhooks/traccar";
    }

    // Otras pestañas
    document.getElementById("inst1Domain").value = state.inst1Domain;
    document.getElementById("inst1Ip").value = state.inst1Ip;
    document.getElementById("cicdTarget").value = state.cicdTarget;
    document.getElementById("cicdGithubUser").value = state.cicdGithubUser;
    document.getElementById("cicdRepoName").value = state.cicdRepoName;

    // Radios accessType
    document.querySelectorAll('input[name="accessType"]').forEach((r) => {
      r.checked = r.value === state.accessType;
    });
    document.getElementById("lblAccessIp").classList.toggle("selected", state.accessType === "ip");
    document.getElementById("lblAccessDomain").classList.toggle("selected", state.accessType === "domain");
    document.getElementById("boxIpAccess").classList.toggle("hidden", state.accessType !== "ip");
    document.getElementById("boxDomainAccess").classList.toggle("hidden", state.accessType !== "domain");

    // Radios buildMode
    document.querySelectorAll('input[name="buildMode"]').forEach((r) => {
      r.checked = r.value === state.buildMode;
    });
    document.getElementById("lblBuildGithubDockerfile").classList.toggle("selected", state.buildMode === "github-dockerfile");
    document.getElementById("lblBuildRepo").classList.toggle("selected", state.buildMode === "repo-inline");
    document.getElementById("lblBuildOfficial").classList.toggle("selected", state.buildMode === "official-image");
    document.getElementById("boxRepoSettings").classList.toggle("hidden", state.buildMode === "official-image");

    // Chips preset
    document.querySelectorAll("[data-instance-preset]").forEach((btn) => {
      btn.classList.toggle("active", parseInt(btn.dataset.instancePreset, 10) === state.instanceNum);
    });

    // Checkboxes de pasos completados
    document.querySelectorAll(".step-done-chk").forEach((chk) => {
      const id = chk.dataset.stepId;
      const done = Boolean(state.completedSteps[id]);
      chk.checked = done;
      chk.closest(".step-card").classList.toggle("completed", done);
    });

    // Tabs de modo superior
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.mode === state.activeMode);
    });
    document.getElementById("view-mototrack").classList.toggle("hidden", state.activeMode !== "mototrack");
    document.getElementById("view-new-instance").classList.toggle("hidden", state.activeMode !== "new-instance");
    document.getElementById("view-github-dockerfile").classList.toggle("hidden", state.activeMode !== "github-dockerfile");
    document.getElementById("view-https-instance1").classList.toggle("hidden", state.activeMode !== "https-instance1");
    document.getElementById("view-cicd").classList.toggle("hidden", state.activeMode !== "cicd");
  }

  function validatePorts() {
    const errors = [];
    const conflictIds = new Set();
    const usedExternal = new Map();

    const exposeWeb = state.accessType === "ip" || state.keepWebPortOpen;
    if (exposeWeb) {
      const wp = parseInt(state.webHostPort, 10);
      if (wp === INSTANCE1_WEB_PORT) {
        errors.push(`El puerto Web ${wp} YA está ocupado por la Plataforma #1. Usa 8083 o 8084.`);
      } else if (wp === parseInt(state.dokployPort, 10)) {
        errors.push(`El puerto Web ${wp} choca con el panel de Dokploy (${state.dokployPort}).`);
      } else if (SYSTEM_RESERVED_PORTS.has(wp) || (wp >= 5001 && wp <= 5269)) {
        errors.push(`El puerto Web ${wp} choca con un puerto del sistema o del rango 5001-5269 de la Plataforma #1.`);
      }
      usedExternal.set(wp, "Panel Web");
    }

    state.protocols.forEach((p) => {
      if (!p.enabled) return;
      const ext = parseInt(p.external, 10);
      if (!ext || ext < 1024 || ext > 65535) {
        errors.push(`${p.name}: puerto externo inválido (${p.external}). Usa un número entre 1024 y 65535.`);
        conflictIds.add(p.id);
        return;
      }
      if (ext >= 5000 && ext <= 5269) {
        errors.push(`${p.name}: el puerto ${ext} pertenece al rango 5000-5269 de tu Plataforma #1. Cámbialo (ej. ${p.internal + calcPortOffset(state.instanceNum)}).`);
        conflictIds.add(p.id);
      }
      if (ext === INSTANCE1_WEB_PORT || ext === parseInt(state.dokployPort, 10) || SYSTEM_RESERVED_PORTS.has(ext)) {
        errors.push(`${p.name}: el puerto ${ext} está ocupado por Dokploy, Web #1 o el sistema Linux.`);
        conflictIds.add(p.id);
      }
      if (usedExternal.has(ext)) {
        errors.push(`Puerto duplicado ${ext}: lo asignaste tanto a "${usedExternal.get(ext)}" como a "${p.name}".`);
        conflictIds.add(p.id);
      } else {
        usedExternal.set(ext, p.name);
      }
    });

    return { errors, conflictIds };
  }

  function renderProtocolsList(conflictIds) {
    const container = document.getElementById("protocolsList");
    container.innerHTML = state.protocols
      .map((p, idx) => {
        const isConflict = conflictIds.has(p.id);
        const transportBadge = p.transport === "both" ? "TCP + UDP" : p.transport.toUpperCase();
        return `
          <div class="proto-item ${p.enabled ? "active" : ""} ${isConflict ? "conflict" : ""}">
            <label class="proto-left">
              <input type="checkbox" data-proto-idx="${idx}" class="proto-chk" ${p.enabled ? "checked" : ""} />
              <div>
                <div class="proto-title">${escapeHtml(p.name)}</div>
                <div class="proto-sub">Interno Traccar: <code>${p.internal}</code> (${transportBadge})</div>
              </div>
            </label>
            <div class="proto-ports">
              <span>VPS:</span>
              <input type="number" data-proto-port-idx="${idx}" class="proto-ext-input" value="${p.external}" min="1024" max="65535" ${p.enabled ? "" : "disabled"} />
              <span>→ ${p.internal}</span>
            </div>
          </div>
        `;
      })
      .join("");

    container.querySelectorAll(".proto-chk").forEach((chk) => {
      chk.addEventListener("change", (e) => {
        const i = parseInt(e.target.dataset.protoIdx, 10);
        state.protocols[i].enabled = e.target.checked;
        renderAll();
      });
    });

    container.querySelectorAll(".proto-ext-input").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        const i = parseInt(e.target.dataset.protoPortIdx, 10);
        state.protocols[i].external = parseInt(e.target.value, 10) || 0;
        updateOutputsOnly();
      });
      inp.addEventListener("blur", () => renderAll());
    });
  }

  function getPublicWebUrl() {
    const ip = state.vpsIp.trim() || "161.97.138.93";
    const dom = state.domainName.trim() || `gps${state.instanceNum}.tudominio.com`;
    if (state.accessType === "domain") {
      return `https://${dom.replace(/^https?:\/\//, "")}`;
    }
    return `http://${ip}:${state.webHostPort}`;
  }

  function buildJdbcUrl(engine, hostPlaceholder, dbName, customPort, requireSsl) {
    const port = customPort || (engine === "mysql" ? 3306 : 5432);
    if (engine === "mysql") {
      const sslVal = requireSsl ? "true" : "false";
      return `jdbc:mysql://${hostPlaceholder}:${port}/${dbName}?zeroDateTimeBehavior=round&serverTimezone=UTC&allowPublicKeyRetrieval=true&useSSL=${sslVal}&allowMultiQueries=true&rewriteBatchedStatements=true&autoReconnect=true&useUnicode=yes&characterEncoding=UTF-8&sessionVariables=sql_mode=''`;
    }
    const sslParam = requireSsl ? "?sslmode=require" : "";
    return `jdbc:postgresql://${hostPlaceholder}:${port}/${dbName}${sslParam}`;
  }

  function generateComposeYaml() {
    const slug = sanitizeSlug(state.serviceSlug);
    const defaultUrl = getPublicWebUrl();
    const exposeWeb = state.accessType === "ip" || state.keepWebPortOpen;

    let buildOrImageBlock = "";
    if (state.buildMode === "repo-inline") {
      buildOrImageBlock = [
        `    # Compila desde tu repositorio evitando el error del submodulo .gitmodules`,
        `    build:`,
        `      context: .`,
        `      dockerfile_inline: |`,
        `        FROM eclipse-temurin:21-jdk AS build-backend`,
        `        RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*`,
        `        WORKDIR /workspace`,
        `        RUN git clone --depth 1 --branch ${state.repoBranch.trim() || "master"} ${state.repoUrl.trim()} .`,
        `        RUN chmod +x gradlew && ./gradlew assemble --no-daemon`,
        ``,
        `        FROM node:22-alpine AS build-frontend`,
        `        RUN apk add --no-cache git`,
        `        WORKDIR /web`,
        `        RUN git clone --depth 1 ${state.webRepoUrl.trim() || "https://github.com/traccar/traccar-web.git"} .`,
        `        RUN npm ci && npm run build`,
        ``,
        `        FROM eclipse-temurin:21-jdk AS build-jre`,
        `        RUN jlink \\`,
        `            --add-modules java.se,jdk.charsets,jdk.crypto.ec,jdk.net,jdk.unsupported \\`,
        `            --strip-debug --no-header-files --no-man-pages --compress=zip-6 \\`,
        `            --output /jre`,
        ``,
        `        FROM debian:bookworm-slim`,
        `        RUN apt-get update && apt-get install -y --no-install-recommends \\`,
        `            ca-certificates wget tzdata && rm -rf /var/lib/apt/lists/*`,
        `        WORKDIR /opt/traccar`,
        `        COPY --from=build-jre /jre /opt/traccar/jre`,
        `        COPY --from=build-backend /workspace/target/tracker-server.jar /opt/traccar/tracker-server.jar`,
        `        COPY --from=build-backend /workspace/target/lib /opt/traccar/lib`,
        `        COPY --from=build-backend /workspace/schema /opt/traccar/schema`,
        `        COPY --from=build-backend /workspace/templates /opt/traccar/templates`,
        `        COPY --from=build-backend /workspace/setup/traccar.xml /opt/traccar/conf/traccar.xml`,
        `        COPY --from=build-frontend /web/build /opt/traccar/web`,
        `        COPY --from=build-frontend /web/src/resources/l10n /opt/traccar/templates/translations`,
        `        RUN mkdir -p /opt/traccar/data /opt/traccar/logs /opt/traccar/media`,
        `        ENV CONFIG_USE_ENVIRONMENT_VARIABLES=true`,
        `        EXPOSE 8082`,
        `        ENTRYPOINT ["/opt/traccar/jre/bin/java", "-XX:+ExitOnOutOfMemoryError"]`,
        `        CMD ["-jar", "tracker-server.jar", "conf/traccar.xml"]`
      ].join("\n");
    } else {
      buildOrImageBlock = `    image: traccar/traccar:latest`;
    }

    const dbDriver = state.dbEngine === "mysql" ? "com.mysql.cj.jdbc.Driver" : "org.postgresql.Driver";
    const dbUrl =
      state.dbEngine === "mysql"
        ? `jdbc:mysql://\${DB_HOST}:3306/\${DB_NAME:-${state.dbName}}?zeroDateTimeBehavior=round&serverTimezone=UTC&allowPublicKeyRetrieval=true&useSSL=false&allowMultiQueries=true&rewriteBatchedStatements=true&autoReconnect=true&useUnicode=yes&characterEncoding=UTF-8&sessionVariables=sql_mode=''`
        : `jdbc:postgresql://\${DB_HOST}:5432/\${DB_NAME:-${state.dbName}}`;

    const portLines = [];
    if (exposeWeb) {
      portLines.push(`      # Acceso Web por IP:${state.webHostPort} -> 8082 interno`);
      portLines.push(`      - "\${PORT_WEB:-${state.webHostPort}}:8082"`);
    } else {
      portLines.push(`      # El panel Web entra por Dominio HTTPS via Traefik (:8082 interno en dokploy-network)`);
    }

    const activeProtos = state.protocols.filter((p) => p.enabled);
    if (activeProtos.length > 0) {
      portLines.push(`      # Puertos GPS desplazados para Instancia #${state.instanceNum} (sin chocar con Plataforma #1)`);
      activeProtos.forEach((p) => {
        if (p.transport === "tcp" || p.transport === "both") {
          portLines.push(`      - "\${PORT_${p.id}:-${p.external}}:${p.internal}"       # ${p.name} (TCP)`);
        }
        if (p.transport === "udp" || p.transport === "both") {
          portLines.push(`      - "\${PORT_${p.id}:-${p.external}}:${p.internal}/udp"   # ${p.name} (UDP)`);
        }
      });
    }

    const portsSection =
      portLines.length > 1 || exposeWeb
        ? `    ports:\n${portLines.join("\n")}\n`
        : "";

    return [
      `services:`,
      `  traccar:`,
      buildOrImageBlock,
      `    restart: always`,
      `    env_file:`,
      `      - path: .env`,
      `        required: false`,
      `    environment:`,
      `      CONFIG_USE_ENVIRONMENT_VARIABLES: "true"`,
      `      DATABASE_DRIVER: ${dbDriver}`,
      `      DATABASE_URL: "${dbUrl}"`,
      `      DATABASE_USER: \${DB_USER:-${state.dbUser}}`,
      `      DATABASE_PASSWORD: \${DB_PASSWORD}`,
      `      MEDIA_PATH: "/opt/traccar/media"`,
      `      WEB_URL: \${PUBLIC_WEB_URL:-${defaultUrl}}`,
      `      WEB_MCP_ENABLE: \${WEB_MCP_ENABLE:-${state.enableMcp ? "true" : "false"}}`,
      portsSection.trimEnd(),
      `    volumes:`,
      `      - ${slug}_logs:/opt/traccar/logs`,
      `      - ${slug}_media:/opt/traccar/media`,
      `    networks:`,
      `      - dokploy-network`,
      `    healthcheck:`,
      `      test: ["CMD", "wget", "-q", "--spider", "http://localhost:8082/api/health"]`,
      `      interval: 1m`,
      `      timeout: 5s`,
      `      start_period: 1m`,
      `      retries: 3`,
      ``,
      `networks:`,
      `  dokploy-network:`,
      `    external: true`,
      ``,
      `volumes:`,
      `  ${slug}_logs:`,
      `  ${slug}_media:`
    ]
      .filter((line) => line !== "")
      .join("\n")
      .replace(/\nnetworks:\n/, "\n\nnetworks:\n")
      .replace(/\nvolumes:\n/, "\n\nvolumes:\n");
  }

  // Generar bloque Environment (adapta nombres nativos si es Application Dockerfile vs Compose)
  function generateEnvBlock() {
    const hostVal = state.dbInternalHost.trim() || `<PEGA_AQUI_EL_INTERNAL_HOST_DE_${state.dbServiceName.toUpperCase().replace(/-/g, "_")}>`;
    const publicUrl = getPublicWebUrl();

    // Si es Servicio Application con Dockerfile, NO hay docker-compose intermedio:
    // hay que pasar directamente las variables nativas que lee Config.java de Traccar!
    if (state.buildMode === "github-dockerfile") {
      const driver = state.dbEngine === "mysql" ? "com.mysql.cj.jdbc.Driver" : "org.postgresql.Driver";
      const jdbc = buildJdbcUrl(state.dbEngine, hostVal, state.dbName.trim() || "traccar2");
      return [
        `# === Environment Settings en Dokploy (Modo Application + Dockerfile) ===`,
        `CONFIG_USE_ENVIRONMENT_VARIABLES=true`,
        `DATABASE_DRIVER=${driver}`,
        `DATABASE_URL=${jdbc}`,
        `DATABASE_USER=${state.dbUser.trim() || "traccar2"}`,
        `DATABASE_PASSWORD=${state.dbPassword.trim()}`,
        ``,
        `# === Red Web, Archivos y Memoria JVM de Produccion ===`,
        `WEB_PORT=8082`,
        `WEB_URL=${publicUrl}`,
        `MEDIA_PATH=/opt/traccar/media`,
        `WEB_MCP_ENABLE=${state.enableMcp ? "true" : "false"}`,
        `JAVA_OPTS=-Xms256m -Xmx1024m`
      ].join("\n");
    }

    const exposeWeb = state.accessType === "ip" || state.keepWebPortOpen;
    const lines = [
      `# === Conexion a la Base de Datos Aparte (${state.dbServiceName}) ===`,
      `DB_HOST=${hostVal}`,
      `DB_NAME=${state.dbName.trim() || "traccar2"}`,
      `DB_USER=${state.dbUser.trim() || "traccar2"}`,
      `DB_PASSWORD=${state.dbPassword.trim()}`,
      ``,
      `# === URL Publica e IA MCP ===`,
      `PUBLIC_WEB_URL=${publicUrl}`,
      `WEB_MCP_ENABLE=${state.enableMcp ? "true" : "false"}`,
      ``,
      `# === Puertos Externos de esta Instancia #${state.instanceNum} ===`
    ];

    if (exposeWeb) {
      lines.push(`PORT_WEB=${state.webHostPort}`);
    }
    state.protocols
      .filter((p) => p.enabled)
      .forEach((p) => {
        lines.push(`PORT_${p.id}=${p.external}`);
      });

    return lines.join("\n");
  }

  function generateSshCommands() {
    const exposeWeb = state.accessType === "ip" || state.keepWebPortOpen;
    const portsToCheck = [];
    if (exposeWeb) portsToCheck.push(state.webHostPort);
    state.protocols.filter((p) => p.enabled).forEach((p) => portsToCheck.push(p.external));

    const grepRegex = portsToCheck.length > 0 ? portsToCheck.map((pt) => `:${pt} `).join("|") : ":8083 ";
    const ufwLines = [];
    if (exposeWeb) {
      ufwLines.push(`sudo ufw allow ${state.webHostPort}/tcp   # Web Instancia #${state.instanceNum}`);
    }
    state.protocols
      .filter((p) => p.enabled)
      .forEach((p) => {
        if (p.transport === "tcp" || p.transport === "both") {
          ufwLines.push(`sudo ufw allow ${p.external}/tcp   # ${p.name}`);
        }
        if (p.transport === "udp" || p.transport === "both") {
          ufwLines.push(`sudo ufw allow ${p.external}/udp   # ${p.name} (UDP)`);
        }
      });

    return [
      `# 1. Verificar que ninguno de estos puertos este ocupado (debe salir en blanco):`,
      `sudo ss -tulnp | grep -E "${grepRegex}"`,
      ``,
      `# 2. Si tienes el firewall UFW activo en el VPS, permite los nuevos puertos:`,
      ufwLines.length > 0 ? ufwLines.join("\n") : `# (Sin puertos externos adicionales)`
    ].join("\n");
  }

  function generatePsCommands() {
    const ip = state.vpsIp.trim() || "161.97.138.93";
    const healthUrl = `${getPublicWebUrl()}/api/health`;
    const sampleProto = state.protocols.find((p) => p.enabled && (p.transport === "tcp" || p.transport === "both"));

    const lines = [
      `# 1. Comprobar que el servidor web y la Base de Datos aparte responden "OK":`,
      `(Invoke-WebRequest "${healthUrl}").Content`
    ];

    if (sampleProto) {
      lines.push(
        ``,
        `# 2. Comprobar que el puerto GPS de ${sampleProto.name} (${sampleProto.external}) esta abierto desde Internet:`,
        `Test-NetConnection -ComputerName ${ip} -Port ${sampleProto.external}`
      );
    }

    const osmand = state.protocols.find((p) => p.id === "OSMAND" && p.enabled);
    if (osmand) {
      lines.push(
        ``,
        `# 3. (Opcional) Enviar una coordenada GPS de prueba simulada (crea antes un GPS con ID 999999):`,
        `Invoke-WebRequest "http://${ip}:${osmand.external}/?id=999999&lat=4.7110&lon=-74.0721&speed=25"`
      );
    }

    return lines.join("\n");
  }

  // Renderiza la tabla de Ports + Volumes para la pestaña Advanced cuando se usa Application (Dockerfile)
  function buildAdvancedMountsAndPortsHtml(slug, exposeWeb, webPort, protocolsList) {
    const portRows = [];
    if (exposeWeb) {
      portRows.push(`
        <tr>
          <td><strong>Panel Web / API</strong></td>
          <td><code>${webPort}</code></td>
          <td><code>8082</code></td>
          <td><code>TCP</code></td>
        </tr>
      `);
    }
    protocolsList.forEach((p) => {
      if (p.transport === "tcp" || p.transport === "both") {
        portRows.push(`
          <tr>
            <td>${escapeHtml(p.name)}</td>
            <td><code>${p.external}</code></td>
            <td><code>${p.internal}</code></td>
            <td><code>TCP</code></td>
          </tr>
        `);
      }
      if (p.transport === "udp" || p.transport === "both") {
        portRows.push(`
          <tr>
            <td>${escapeHtml(p.name)} (UDP)</td>
            <td><code>${p.external}</code></td>
            <td><code>${p.internal}</code></td>
            <td><code>UDP</code></td>
          </tr>
        `);
      }
    });

    return `
      <div class="alert alert-warning mb-12">
        📌 <strong>Importante al usar <code>Dockerfile</code> (Servicio Application):</strong> Como aquí no hay archivo <code>docker-compose.yml</code>, debes registrar los <strong>2 Volúmenes</strong> y los <strong>Puertos GPS</strong> en la pestaña <strong><code>Advanced</code></strong> de Dokploy (una sola vez):
      </div>

      <h4 class="mb-8">A) En pestaña <code>Advanced</code> → sección <code>Volumes / Mounts</code> → clic en <code>Add Volume</code> (2 veces):</h4>
      <div class="kv-grid mb-12">
        <div class="kv-box"><small>Volumen 1 (Logs)</small><strong>Type: Volume | Name: ${escapeHtml(slug)}_logs | Mount Path: /opt/traccar/logs</strong></div>
        <div class="kv-box"><small>Volumen 2 (Fotos/Media)</small><strong>Type: Volume | Name: ${escapeHtml(slug)}_media | Mount Path: /opt/traccar/media</strong></div>
      </div>

      <h4 class="mb-8">B) En pestaña <code>Advanced</code> → sección <code>Ports</code> → clic en <code>Add Port</code> para cada fila:</h4>
      <table class="data-table">
        <thead>
          <tr>
            <th>Uso / Marca GPS</th>
            <th>Published Port (Externo VPS)</th>
            <th>Target Port (Interno Contenedor)</th>
            <th>Protocol</th>
          </tr>
        </thead>
        <tbody>
          ${portRows.join("") || `<tr><td colspan="4">Sin puertos externos seleccionados.</td></tr>`}
        </tbody>
      </table>
    `;
  }

  function updateOutputsOnly() {
    saveState();

    const ip = state.vpsIp.trim() || "161.97.138.93";
    const offset = calcPortOffset(state.instanceNum);
    document.getElementById("previewIpUrl").textContent = `http://${ip}:${state.webHostPort}`;
    document.getElementById("lblKeepPort").textContent = state.webHostPort;
    document.getElementById("lblOffsetInfo").textContent = `+${offset} → rango ${5000 + offset}`;

    const badChars = /[#&?@\s"'\\]/.test(state.dbPassword);
    document.getElementById("passWarning").classList.toggle("hidden", !badChars);

    const { errors, conflictIds } = validatePorts();
    const portAlerts = document.getElementById("portAlerts");
    if (errors.length > 0) {
      portAlerts.classList.remove("hidden");
      portAlerts.innerHTML = `<strong>⚠️ Conflicto de puertos detectado:</strong><ul class="instruction-list mt-12">${errors
        .map((e) => `<li>${escapeHtml(e)}</li>`)
        .join("")}</ul>`;
    } else {
      portAlerts.classList.add("hidden");
    }

    document.querySelectorAll(".proto-item").forEach((el, idx) => {
      const proto = state.protocols[idx];
      if (proto) {
        el.classList.toggle("conflict", conflictIds.has(proto.id));
      }
    });

    // Barra de progreso
    const totalSteps = 6;
    const doneCount = Object.values(state.completedSteps).filter(Boolean).length;
    const pct = Math.round((doneCount / totalSteps) * 100);
    document.getElementById("progressTitle").textContent = `Progreso de tu despliegue: ${doneCount} de ${totalSteps} pasos completados`;
    document.getElementById("progressPercent").textContent = `${pct}%`;
    document.getElementById("progressBarFill").style.width = `${pct}%`;

    const slug = sanitizeSlug(state.serviceSlug);
    const activeProtos = state.protocols.filter((p) => p.enabled);
    const minPort = activeProtos.length ? Math.min(...activeProtos.map((p) => p.external)) : "-";
    const maxPort = activeProtos.length ? Math.max(...activeProtos.map((p) => p.external)) : "-";

    document.getElementById("isolationSummary").innerHTML = `
      <div class="summary-pill">
        <span>Acceso Panel Web</span>
        <strong>${escapeHtml(getPublicWebUrl())}</strong>
      </div>
      <div class="summary-pill">
        <span>Servicio BD Aparte</span>
        <strong>${escapeHtml(state.dbServiceName)} (${escapeHtml(state.dbName)})</strong>
      </div>
      <div class="summary-pill">
        <span>Rango GPS Externo</span>
        <strong>${minPort} – ${maxPort} (${activeProtos.length} marcas)</strong>
      </div>
      <div class="summary-pill">
        <span>Modo de Despliegue</span>
        <strong>${state.buildMode === "github-dockerfile" ? "Application (GitHub + Dockerfile)" : "Compose (YAML)"}</strong>
      </div>
    `;

    // PASO 1
    const dbImage = state.dbEngine === "mysql" ? "mysql:lts" : "postgres:17-alpine";
    const dbEngineTitle = state.dbEngine === "mysql" ? "MySQL" : "PostgreSQL";
    const dokployUrl = `http://${ip}:${state.dokployPort}`;
    document.getElementById("step1Content").innerHTML = `
      <ol class="instruction-list">
        <li>Abre tu panel de Dokploy en <a href="${escapeHtml(dokployUrl)}" target="_blank" rel="noopener"><code>${escapeHtml(dokployUrl)}</code></a>.</li>
        <li>Ve a <strong>Projects</strong> → <strong>Create Project</strong> y escribe: <code>${escapeHtml(state.projectName)}</code>.</li>
        <li>Dentro del proyecto, haz clic en <strong>Create Service</strong> → <strong>Database</strong> → elige <strong>${dbEngineTitle}</strong> y copia estos valores:</li>
      </ol>
      <div class="kv-grid">
        <div class="kv-box"><small>Name</small><strong>${escapeHtml(state.dbServiceName)}</strong></div>
        <div class="kv-box"><small>Database Name</small><strong>${escapeHtml(state.dbName)}</strong></div>
        <div class="kv-box"><small>Database User</small><strong>${escapeHtml(state.dbUser)}</strong></div>
        <div class="kv-box"><small>Database Password</small><strong>${escapeHtml(state.dbPassword)}</strong></div>
        <div class="kv-box"><small>Docker Image</small><strong>${dbImage}</strong></div>
      </div>
      <ol class="instruction-list" start="4">
        <li>Entra a <code>${escapeHtml(state.dbServiceName)}</code> y pulsa <strong>Deploy / Start</strong> hasta que esté <strong>Verde (Running)</strong>.</li>
        <li>En <strong>Internal Credentials</strong>, copia el <strong>Internal Host</strong> y pégalo aquí abajo:</li>
      </ol>
      <div class="input-with-btn mt-12">
        <input type="text" id="inlineInternalHost" value="${escapeHtml(state.dbInternalHost)}" placeholder="Pega aquí el Internal Host que te mostró Dokploy (ej: plataforma-gps-2-traccar-db-2-abc123)" />
      </div>
    `;

    const inlineInput = document.getElementById("inlineInternalHost");
    if (inlineInput) {
      inlineInput.addEventListener("input", (e) => {
        state.dbInternalHost = e.target.value;
        document.getElementById("dbInternalHost").value = state.dbInternalHost;
        saveState();
        document.getElementById("outEnvBlock").textContent = generateEnvBlock();
        document.getElementById("missingHostNotice").classList.toggle("hidden", Boolean(state.dbInternalHost.trim()));
      });
    }

    // PASO 2: Cambia dinámicamente según sea Application (GitHub + Dockerfile) vs Compose
    const repoClean = state.repoUrl.replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "");
    if (state.buildMode === "github-dockerfile") {
      document.getElementById("step2Title").textContent = "Crear Servicio Application → Conectar GitHub + Dockerfile";
      document.getElementById("step2Tag").textContent = "Application + GitHub";
      document.getElementById("step2ComposeBox").classList.add("hidden");
      const appGuide = document.getElementById("step2AppGuide");
      appGuide.classList.remove("hidden");
      appGuide.innerHTML = `
        <ol class="instruction-list">
          <li>Asegúrate de haber subido a tu GitHub los nuevos archivos <code>Dockerfile</code> y <code>.dockerignore</code> de la raíz del proyecto (<code>git add Dockerfile .dockerignore && git commit -m "feat: add production Dockerfile" && git push origin ${escapeHtml(state.repoBranch || "master")}</code>).</li>
          <li>Dentro del proyecto <strong>${escapeHtml(state.projectName)}</strong> en Dokploy, haz clic en <strong>Create Service</strong> → elige <strong><code>Application</code></strong> (NO Compose) y llámalo <code>${escapeHtml(state.composeServiceName)}</code>.</li>
          <li>En la pestaña <strong>General</strong>, configúralo exactamente igual a tus capturas:</li>
        </ol>

        <div class="dokploy-mock">
          <div class="dokploy-mock-header">
            <span class="dokploy-mock-title">Deploy Settings &amp; Provider (Pestaña General)</span>
            <div class="dokploy-pills">
              <span class="dk-pill on">● Autodeploy: ON</span>
              <span class="dk-pill off">○ Enable Submodules: OFF (Apagado)</span>
            </div>
          </div>
          <div class="dk-grid">
            <div class="dk-field"><span>Provider</span><strong>Github</strong></div>
            <div class="dk-field"><span>Repository</span><strong>${escapeHtml(repoClean)}</strong></div>
            <div class="dk-field"><span>Branch (¡Ojo: en este repo es master!)</span><strong>${escapeHtml(state.repoBranch || "master")}</strong></div>
            <div class="dk-field"><span>Build Path</span><strong>/</strong></div>
            <div class="dk-field"><span>Trigger Type</span><strong>On Push</strong></div>
            <div class="dk-field"><span>Build Type</span><strong>● Dockerfile</strong></div>
            <div class="dk-field"><span>Docker File</span><strong>Dockerfile</strong></div>
            <div class="dk-field"><span>Docker Context Path</span><strong>(dejar vacío / default: .)</strong></div>
          </div>
        </div>
        <p class="mt-12">Haz clic en <strong>Save</strong> tanto en el bloque <em>Provider</em> como en el bloque <em>Build Type</em>.</p>
      `;
    } else {
      document.getElementById("step2Title").textContent = "Crear el Programa (Servicio Compose) y Pegar este YAML";
      document.getElementById("step2Tag").textContent = "Compose Raw";
      document.getElementById("step2AppGuide").classList.add("hidden");
      document.getElementById("step2ComposeBox").classList.remove("hidden");
      document.getElementById("step2Instructions").innerHTML = `
        <li>Dentro del proyecto <strong>${escapeHtml(state.projectName)}</strong>, haz clic en <strong>Create Service</strong> → <strong>Compose</strong>.</li>
        <li>En <strong>Name</strong> escribe <code>${escapeHtml(state.composeServiceName)}</code> y en <strong>Compose Type</strong> deja <code>Docker Compose</code>.</li>
        <li>En la pestaña <strong>General</strong> → sección <strong>Provider</strong>, selecciona <strong>Raw</strong>.</li>
        <li>Copia el siguiente YAML generado para ti, pégalo en <strong>Compose File</strong> y pulsa <strong>Save</strong>:</li>
      `;
      document.getElementById("outComposeYaml").textContent = generateComposeYaml();
    }

    // PASO 3
    document.getElementById("missingHostNotice").classList.toggle("hidden", Boolean(state.dbInternalHost.trim()));
    document.getElementById("step3Instructions").innerHTML =
      state.buildMode === "github-dockerfile"
        ? `
          <li>Entra a la pestaña <strong>Environment</strong> de tu Application <code>${escapeHtml(state.composeServiceName)}</code>.</li>
          <li>En la caja grande <strong>Environment Settings</strong> pega estas variables nativas de Traccar (deja <em>Build-time Arguments</em> vacío salvo que uses un fork propio de <code>traccar-web</code>) y pulsa <strong>Save</strong>:</li>
        `
        : `
          <li>En el mismo servicio <code>${escapeHtml(state.composeServiceName)}</code>, entra a la pestaña <strong>Environment</strong>.</li>
          <li>Copia y pega este bloque y haz clic en <strong>Save</strong>:</li>
        `;
    document.getElementById("outEnvBlock").textContent = generateEnvBlock();

    // PASO 4: Dominios + (Si es Application Dockerfile, incluye Advanced -> Volumes & Ports!)
    const domClean = (state.domainName.trim() || `gps${state.instanceNum}.tudominio.com`).replace(/^https?:\/\//, "");
    const exposeWeb = state.accessType === "ip" || state.keepWebPortOpen;
    let step4Html = "";

    if (state.accessType === "domain") {
      document.getElementById("step4Title").textContent =
        state.buildMode === "github-dockerfile"
          ? `Configurar Pestañas Domains (${domClean}) y Advanced (Volúmenes y Puertos)`
          : `Configurar DNS y Dominio HTTPS (${domClean})`;
      document.getElementById("step4Tag").textContent = "Domains + SSL";
      step4Html += `
        <ol class="instruction-list">
          <li>En tu proveedor DNS crea un registro <strong>Tipo A</strong> de <code>${escapeHtml(domClean)}</code> apuntando a <code>${escapeHtml(ip)}</code> <em>(nube gris en Cloudflare)</em>.</li>
          <li>En Dokploy → <code>${escapeHtml(state.composeServiceName)}</code> → pestaña <strong>Domains</strong> → <strong>Add Domain</strong>:</li>
        </ol>
        <div class="kv-grid mb-12">
          ${state.buildMode === "github-dockerfile" ? "" : `<div class="kv-box"><small>Service Name</small><strong>traccar</strong></div>`}
          <div class="kv-box"><small>Host</small><strong>${escapeHtml(domClean)}</strong></div>
          <div class="kv-box"><small>Path</small><strong>/</strong></div>
          <div class="kv-box"><small>Container Port</small><strong>8082</strong></div>
          <div class="kv-box"><small>HTTPS / Certificate</small><strong>ON (Let's Encrypt)</strong></div>
        </div>
      `;
    } else {
      document.getElementById("step4Title").textContent =
        state.buildMode === "github-dockerfile"
          ? `Configurar Pestaña Advanced (Volúmenes Persistentes y Puertos GPS + Web)`
          : `Acceso Directo por IP (${ip}:${state.webHostPort})`;
      document.getElementById("step4Tag").textContent =
        state.buildMode === "github-dockerfile" ? "Pestaña Advanced" : "Sin Dominio";
      if (state.buildMode !== "github-dockerfile") {
        step4Html += `
          <div class="alert alert-success">
            ✅ Elegiste <strong>Acceso por IP + Puerto</strong>. Ya incluimos <code>"${state.webHostPort}:8082"</code> en tu YAML del Paso 2, así que no tienes que configurar nada en la pestaña Domains por ahora.
          </div>
        `;
      }
    }

    if (state.buildMode === "github-dockerfile") {
      step4Html += buildAdvancedMountsAndPortsHtml(slug, exposeWeb, state.webHostPort, activeProtos);
    }
    document.getElementById("step4Content").innerHTML = step4Html;

    // PASO 5
    const buildTimeNote =
      state.buildMode === "official-image"
        ? "Como elegiste <strong>Imagen oficial</strong>, el Deploy tardará apenas <strong>~20 segundos</strong>."
        : "El primer Deploy compilará Java 21 + React con el <code>Dockerfile</code> (tarda <strong>~4 a 6 minutos</strong> la primera vez; los siguientes deploys usan caché de capas Docker y son mucho más rápidos).";

    document.getElementById("outSshCommands").textContent = generateSshCommands();
    document.getElementById("deployInstructions").innerHTML = `
      <div class="alert alert-warning">
        🚀 <strong>Desplegar:</strong> Ve a la pestaña <strong>General</strong> de <code>${escapeHtml(state.composeServiceName)}</code> y pulsa el botón blanco <strong>Deploy</strong>.<br/>
        ${buildTimeNote}<br/>
        Cuando termine, entra a <a href="${escapeHtml(getPublicWebUrl())}" target="_blank" rel="noopener"><strong>${escapeHtml(getPublicWebUrl())}</strong></a> y regístrate para crear el usuario Administrador.
      </div>
    `;
    document.getElementById("outPsCommands").textContent = generatePsCommands();

    // PASO 6
    const rowsHtml = activeProtos
      .map((p) => {
        const configTarget = p.isHttpApp
          ? state.accessType === "domain"
            ? `URL en la App: <code>${escapeHtml(getPublicWebUrl())}</code> o <code>http://${escapeHtml(ip)}:${p.external}</code>`
            : `URL en la App: <code>http://${escapeHtml(ip)}:${p.external}</code>`
          : `IP: <code>${escapeHtml(ip)}</code> &nbsp;|&nbsp; Puerto: <strong><code>${p.external}</code></strong>`;
        const trans = p.transport === "both" ? "TCP o UDP" : p.transport.toUpperCase();
        return `
          <tr>
            <td><strong>${escapeHtml(p.name)}</strong></td>
            <td><code>${p.external}</code> <small>(→ ${p.internal})</small></td>
            <td>${trans}</td>
            <td>${configTarget}</td>
          </tr>
        `;
      })
      .join("");

    document.getElementById("clientSheetBox").innerHTML = `
      <div class="kv-grid mb-12">
        <div class="kv-box"><small>Proyecto / Plataforma</small><strong>${escapeHtml(state.projectName)}</strong></div>
        <div class="kv-box"><small>Panel Web de Rastreo</small><strong>${escapeHtml(getPublicWebUrl())}</strong></div>
        <div class="kv-box"><small>IP Fija para GPS</small><strong>${escapeHtml(ip)}</strong></div>
        <div class="kv-box"><small>Zona Horaria en el GPS</small><strong>UTC (GMT+0)</strong></div>
      </div>
      <table class="data-table">
        <thead>
          <tr>
            <th>Marca / Protocolo</th>
            <th>Puerto Asignado</th>
            <th>Transporte</th>
            <th>Qué programar en el GPS / App</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || `<tr><td colspan="4">Marca al menos un protocolo GPS en el panel izquierdo.</td></tr>`}
        </tbody>
      </table>
    `;
  }

  // Renderizar la pestaña dedicada: GitHub + Dockerfile con Componentes Separados
  function renderGithubDockerfileTab() {
    const instNum = parseInt(state.ghAppInstance, 10) || 2;
    const offset = calcPortOffset(instNum);
    const defaultWebPort = instNum === 1 ? 8082 : 8081 + instNum;
    const slug = instNum === 1 ? "traccar1" : `traccar${instNum}`;
    const appServiceName = state.ghAppServiceName.trim() || `traccar-app-${instNum}`;
    const dbServiceName = state.ghAppDbServiceName.trim() || `traccar-db-${instNum}`;
    const urlTrim = state.ghAppUrl.trim() || `http://161.97.138.93:${defaultWebPort}`;
    const isHttpsDomain = urlTrim.startsWith("https://");
    const domainHost = urlTrim.replace(/^https?:\/\//, "").split("/")[0].split(":")[0];

    const isExtDb = state.ghDbMode === "external-server";
    const defaultDbPort = state.ghAppDbEngine === "mysql" ? 3306 : 5432;
    const dbPort = isExtDb ? (parseInt(state.ghAppDbPort, 10) || defaultDbPort) : defaultDbPort;
    const useSsl = isExtDb && Boolean(state.ghAppDbSsl);
    const dbHost =
      state.ghAppDbHost.trim() ||
      (isExtDb ? "<IP_O_DOMINIO_BD_EXTERNA>" : `<PEGA_INTERNAL_HOST_DE_${dbServiceName.toUpperCase().replace(/-/g, "_")}>`);
    const dbName = state.ghAppDbName.trim() || (instNum === 1 ? "traccar" : `traccar${instNum}`);
    const dbUser = state.ghAppDbUser.trim() || (instNum === 1 ? "traccar" : `traccar${instNum}`);
    const dbPass = state.ghAppDbPass.trim() || "ClaveSegura2026";
    const dbDriver = state.ghAppDbEngine === "mysql" ? "com.mysql.cj.jdbc.Driver" : "org.postgresql.Driver";
    const jdbcUrl = buildJdbcUrl(state.ghAppDbEngine, dbHost, dbName, dbPort, useSsl);

    // 1. Mapa Visual Dinámico de los Servicios Separados
    const archNodes = [];
    archNodes.push(`
      <div class="arch-node">
        <small>Servicio 1: Backend GPS (Application)</small>
        <strong>🐙 ${escapeHtml(appServiceName)}</strong>
        <p>Repo: <code>${escapeHtml(state.ghAppRepo)}</code> (<code>Dockerfile</code>)<br/>Web/API: <code>${escapeHtml(urlTrim)}</code><br/>Puertos GPS: Rango ${5000 + offset}</p>
      </div>
    `);

    if (state.ghDbMode === "dokploy-service") {
      archNodes.push(`
        <div class="arch-node db-node">
          <small>Servicio 2: Base de Datos Aparte (Dokploy)</small>
          <strong>🗄️ ${escapeHtml(dbServiceName)} (${state.ghAppDbEngine === "mysql" ? "MySQL" : "PostgreSQL"})</strong>
          <p>Contenedor propio con backups independientes.<br/>Conecta en privado por <code>dokploy-network</code>.</p>
        </div>
      `);
    } else if (state.ghDbMode === "external-server") {
      archNodes.push(`
        <div class="arch-node db-node">
          <small>Servicio 2: Base de Datos en Otro Servidor</small>
          <strong>☁️ ${escapeHtml(dbHost)}:${dbPort}</strong>
          <p>Fuera del VPS de Dokploy.<br/>Conexión remota ${useSsl ? "cifrada con SSL" : "directa TCP"}.</p>
        </div>
      `);
    } else {
      archNodes.push(`
        <div class="arch-node db-node">
          <small>Servicio 2: BD Lógica Separada (Mismo Motor)</small>
          <strong>🗄️ DB <code>${escapeHtml(dbName)}</code> en <code>${escapeHtml(dbServiceName)}</code></strong>
          <p>Reutiliza un motor SQL existente en Dokploy pero con tablas y usuario 100% separados.</p>
        </div>
      `);
    }

    if (state.ghFrontendMode === "separate-service") {
      archNodes.push(`
        <div class="arch-node fe-node">
          <small>Servicio 3: Frontend Web Separado</small>
          <strong>🎨 Panel Web en otro Servicio / Dominio</strong>
          <p>Corre en <code>${escapeHtml(state.ghFrontendOrigin)}</code> y consume la API/WebSocket del Backend vía CORS.</p>
        </div>
      `);
    } else if (state.ghFrontendMode === "integrated-custom-repo") {
      archNodes.push(`
        <div class="arch-node fe-node">
          <small>Frontend Personalizado (Repo Propio)</small>
          <strong>🎨 ${escapeHtml(state.ghCustomWebRepo.replace(/^https?:\/\/github\.com\//, ""))}</strong>
          <p>Tu repo separado de React se compila dentro del Dockerfile vía <code>Build-time Arguments</code>.</p>
        </div>
      `);
    }

    if (state.ghExtraServiceMode === "redis-forward") {
      archNodes.push(`
        <div class="arch-node ext-node">
          <small>Servicio Extra: Redis Aparte</small>
          <strong>⚡ Redis Pub/Sub Stream</strong>
          <p>Traccar publica cada posición GPS en vivo hacia <code>${escapeHtml(state.ghForwardTarget || "redis://...")}</code>.</p>
        </div>
      `);
    } else if (state.ghExtraServiceMode === "webhook-forward") {
      archNodes.push(`
        <div class="arch-node ext-node">
          <small>Servicio Extra: Tu Propia API Backend</small>
          <strong>🔗 Webhook HTTP JSON</strong>
          <p>Traccar reenvía cada posición GPS en JSON a <code>${escapeHtml(state.ghForwardTarget || "https://...")}</code>.</p>
        </div>
      `);
    }

    document.getElementById("ghArchitectureDiagram").innerHTML = `
      <div class="arch-flow">${archNodes.join("")}</div>
    `;

    // 2. Construir Environment Settings según todas las piezas separadas elegidas
    const envLines = [
      `CONFIG_USE_ENVIRONMENT_VARIABLES=true`,
      `DATABASE_DRIVER=${dbDriver}`,
      `DATABASE_URL=${jdbcUrl}`,
      `DATABASE_USER=${dbUser}`,
      `DATABASE_PASSWORD=${dbPass}`,
      `WEB_PORT=8082`,
      `WEB_URL=${urlTrim}`,
      `MEDIA_PATH=/opt/traccar/media`,
      `WEB_MCP_ENABLE=true`,
      `JAVA_OPTS=${state.ghAppJavaRam}`
    ];

    if (state.ghFrontendMode === "separate-service") {
      envLines.push(
        ``,
        `# Permiso CORS para que tu Frontend separado pueda llamar a /api/* y /api/socket:`,
        `WEB_ORIGIN=${state.ghFrontendOrigin.trim() || "*"}`,
        `WEB_SAME_SITE_COOKIE=none`
      );
    }

    if (state.ghExtraServiceMode === "redis-forward") {
      envLines.push(
        ``,
        `# Reenvio en tiempo real hacia tu servicio Redis separado:`,
        `FORWARD_ENABLE=true`,
        `FORWARD_TYPE=redis`,
        `FORWARD_URL=${state.ghForwardTarget.trim() || "redis://mi-redis-dokploy:6379"}`
      );
    } else if (state.ghExtraServiceMode === "webhook-forward") {
      envLines.push(
        ``,
        `# Reenvio en tiempo real en JSON hacia tu otra API / Microservicio separado:`,
        `FORWARD_ENABLE=true`,
        `FORWARD_TYPE=json`,
        `FORWARD_URL=${state.ghForwardTarget.trim() || "https://mi-otro-backend.com/api/gps-webhook"}`
      );
    }

    const envSettingsBlock = envLines.join("\n");

    const buildArgsBlock =
      state.ghFrontendMode === "integrated-custom-repo"
        ? [
            `TRACCAR_WEB_REPO=${state.ghCustomWebRepo.trim()}`,
            `TRACCAR_WEB_BRANCH=${state.ghCustomWebBranch.trim() || "master"}`
          ].join("\n")
        : [
            `# Dejalo vacio (usara el frontend oficial).`,
            `# Si separas tu codigo frontend en otro repo de GitHub, elige arriba la opcion 2.`
          ].join("\n");

    const gitPushFirstTime = [
      `git add Dockerfile .dockerignore`,
      `git commit -m "feat: add production Dockerfile and .dockerignore for Dokploy"`,
      `git push origin ${state.ghAppBranch.trim() || "master"}`
    ].join("\n");

    // 3. Paso de Base de Datos Separada según el modo A / B / C elegido
    let dbStepHtml = "";
    const dbImage = state.ghAppDbEngine === "mysql" ? "mysql:lts" : "postgres:17-alpine";
    const dbTitle = state.ghAppDbEngine === "mysql" ? "MySQL" : "PostgreSQL";

    if (state.ghDbMode === "dokploy-service") {
      dbStepHtml = `
        <div class="step-card">
          <div class="step-header"><span class="step-num">Paso 1 (BD Aparte)</span><h3>Crear el Servicio <code>Database</code> Independiente en Dokploy</h3></div>
          <div class="step-body">
            <ol class="instruction-list">
              <li>En tu proyecto de Dokploy (o incluso en un proyecto aparte llamado <code>Bases de Datos</code>), haz clic en <strong>Create Service → Database → ${dbTitle}</strong>.</li>
              <li>Rellena estos datos para crear el contenedor exclusivo de Base de Datos:</li>
            </ol>
            <div class="kv-grid">
              <div class="kv-box"><small>Name</small><strong>${escapeHtml(dbServiceName)}</strong></div>
              <div class="kv-box"><small>Database Name</small><strong>${escapeHtml(dbName)}</strong></div>
              <div class="kv-box"><small>Database User</small><strong>${escapeHtml(dbUser)}</strong></div>
              <div class="kv-box"><small>Database Password</small><strong>${escapeHtml(dbPass)}</strong></div>
              <div class="kv-box"><small>Docker Image</small><strong>${dbImage}</strong></div>
            </div>
            <ol class="instruction-list" start="3">
              <li>Pulsa <strong>Deploy / Start</strong> en <code>${escapeHtml(dbServiceName)}</code> hasta que esté en <strong>Verde (Running)</strong>.</li>
              <li>Copia su <strong>Internal Host</strong> (en <em>Internal Credentials</em>) y pégalo arriba en el campo <em>"Internal Host de la BD en Dokploy"</em>. No abras External Port: ambos servicios hablarán en privado por <code>dokploy-network</code>.</li>
            </ol>
          </div>
        </div>
      `;
    } else if (state.ghDbMode === "external-server") {
      const sqlCreate =
        state.ghAppDbEngine === "mysql"
          ? `CREATE DATABASE ${dbName} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\nCREATE USER '${dbUser}'@'%' IDENTIFIED BY '${dbPass}';\nGRANT ALL PRIVILEGES ON ${dbName}.* TO '${dbUser}'@'%';\nFLUSH PRIVILEGES;`
          : `CREATE USER ${dbUser} WITH PASSWORD '${dbPass}';\nCREATE DATABASE ${dbName} OWNER ${dbUser} ENCODING 'UTF8';`;
      dbStepHtml = `
        <div class="step-card">
          <div class="step-header"><span class="step-num">Paso 1 (BD Externa)</span><h3>Preparar la Base de Datos en tu Otro Servidor / Cloud Externo</h3></div>
          <div class="step-body">
            <ol class="instruction-list">
              <li>En tu servidor externo de base de datos (<code>${escapeHtml(dbHost)}:${dbPort}</code>), crea la base de datos vacía ejecutando:</li>
            </ol>
            <pre class="code-block mb-12"><code>${escapeHtml(sqlCreate)}</code></pre>
            <ol class="instruction-list" start="2">
              <li><strong>Firewall del servidor de BD:</strong> Autoriza conexiones entrantes al puerto <code>${dbPort}</code> únicamente desde la IP pública de tu VPS Dokploy (<code>${escapeHtml(state.vpsIp || "161.97.138.93")}</code>).</li>
              <li>Al arrancar Traccar en Dokploy, Liquibase se conectará remotamente${useSsl ? " con SSL" : ""} y creará las 52 tablas automáticamente.</li>
            </ol>
          </div>
        </div>
      `;
    } else {
      const sqlShared =
        state.ghAppDbEngine === "mysql"
          ? `mysql -u root -p -e "CREATE DATABASE ${dbName} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER '${dbUser}'@'%' IDENTIFIED BY '${dbPass}'; GRANT ALL PRIVILEGES ON ${dbName}.* TO '${dbUser}'@'%'; FLUSH PRIVILEGES;"`
          : `psql -U postgres -c "CREATE USER ${dbUser} WITH PASSWORD '${dbPass}';" && psql -U postgres -c "CREATE DATABASE ${dbName} OWNER ${dbUser} ENCODING 'UTF8';"`;
      dbStepHtml = `
        <div class="step-card">
          <div class="step-header"><span class="step-num">Paso 1 (BD Aislada)</span><h3>Crear una Segunda Base de Datos Aislada en tu ${dbTitle} Existente</h3></div>
          <div class="step-body">
            <ol class="instruction-list">
              <li>Entra en Dokploy a tu servicio ${dbTitle} ya existente → abre su pestaña <strong>Terminal</strong> (o Open Terminal) y ejecuta este comando para crear la nueva BD y usuario totalmente separados:</li>
            </ol>
            <pre class="code-block mb-12"><code>${escapeHtml(sqlShared)}</code></pre>
            <ol class="instruction-list" start="2">
              <li>Copia el <strong>Internal Host</strong> de ese servicio ${dbTitle} existente y pégalo arriba en <em>"Internal Host del Postgres existente"</em>. Tus datos quedarán en un esquema/BD 100% separado sin gastar RAM en otro motor SQL.</li>
            </ol>
          </div>
        </div>
      `;
    }

    // Bloque extra si eligió Frontend en servicio separado
    const separateFrontendStepHtml =
      state.ghFrontendMode === "separate-service"
        ? `
        <div class="step-card">
          <div class="step-header"><span class="step-num">Extra (Frontend Aparte)</span><h3>Cómo Conectar tu Servicio Frontend Separado (<code>${escapeHtml(state.ghFrontendOrigin)}</code>)</h3></div>
          <div class="step-body">
            <ol class="instruction-list">
              <li>Despliega tu repositorio de <code>traccar-web</code> como <strong>otro servicio <code>Application</code> aparte</strong> en Dokploy (o en Vercel / Cloudflare Pages) con su propio dominio <code>${escapeHtml(state.ghFrontendOrigin)}</code>.</li>
              <li>En tu proyecto React separado (<code>vite.config.js</code> o proxy Nginx del frontend), apunta las rutas <code>/api</code> y <code>/api/socket</code> hacia la URL de este Backend Traccar: <code>${escapeHtml(urlTrim)}</code>.</li>
              <li>Ya agregamos automáticamente <code>WEB_ORIGIN=${escapeHtml(state.ghFrontendOrigin)}</code> en las variables de abajo para que Traccar acepte las peticiones desde ese otro dominio sin bloqueo CORS.</li>
            </ol>
          </div>
        </div>
      `
        : "";

    const sampleProtos = DEFAULT_PROTOCOLS.filter((p) => p.common).map((p) => ({
      ...p,
      external: p.internal + offset
    }));

    const domainsSectionHtml = isHttpsDomain
      ? `
        <div class="step-card">
          <div class="step-header"><span class="step-num">Paso 4 (Domains)</span><h3>Pestaña <code>Domains</code> en <code>${escapeHtml(appServiceName)}</code></h3></div>
          <div class="step-body">
            <p class="mb-8">En tu servicio Application <code>${escapeHtml(appServiceName)}</code> → pestaña <strong>Domains</strong> → <strong>Add Domain</strong>:</p>
            <div class="kv-grid">
              <div class="kv-box"><small>Host</small><strong>${escapeHtml(domainHost)}</strong></div>
              <div class="kv-box"><small>Path</small><strong>/</strong></div>
              <div class="kv-box"><small>Container Port</small><strong>8082</strong></div>
              <div class="kv-box"><small>HTTPS / Certificate</small><strong>ON (Let's Encrypt)</strong></div>
            </div>
          </div>
        </div>
      `
      : `
        <div class="step-card">
          <div class="step-header"><span class="step-num">Paso 4 (Domains)</span><h3>Pestaña <code>Domains</code> (Opcional si entras por IP)</h3></div>
          <div class="step-body">
            <p>Como tu URL actual es por IP (<code>${escapeHtml(urlTrim)}</code>), deja <strong>Domains</strong> vacío y publica el puerto <code>${defaultWebPort} → 8082</code> en la pestaña <strong>Advanced → Ports</strong> del Paso 5.</p>
          </div>
        </div>
      `;

    document.getElementById("ghAppRenderedGuide").innerHTML = `
      <!-- PASO 0: SUBIR EL DOCKERFILE -->
      <div class="step-card">
        <div class="step-header"><span class="step-num">Paso 0</span><h3>Subir <code>Dockerfile</code> y <code>.dockerignore</code> a tu GitHub (1 sola vez)</h3></div>
        <div class="step-body">
          <p class="mb-8">Sube a tu repositorio el <code>Dockerfile</code> de producción de la raíz:</p>
          <div class="code-toolbar">
            <span>💻 Terminal en tu PC</span>
            <button type="button" class="btn btn-copy" id="btnCopyGitFirstPush">📋 Copiar comandos Git</button>
          </div>
          <pre class="code-block"><code id="codeGitFirstPush">${escapeHtml(gitPushFirstTime)}</code></pre>
        </div>
      </div>

      <!-- PASO 1: LA BASE DE DATOS SEPARADA -->
      ${dbStepHtml}

      <!-- PASO 2: APPLICATION GENERAL (GITHUB + DOCKERFILE) -->
      <div class="step-card">
        <div class="step-header"><span class="step-num">Paso 2 (Backend App)</span><h3>Crear Servicio <code>Application</code> (<code>${escapeHtml(appServiceName)}</code>) → Pestaña <code>General</code></h3></div>
        <div class="step-body">
          <p class="mb-8">Por separado de la Base de Datos, haz clic en <strong>Create Service → Application</strong>, llámalo <code>${escapeHtml(appServiceName)}</code> y configura <strong>General</strong> así:</p>

          <div class="dokploy-mock">
            <div class="dokploy-mock-header">
              <span class="dokploy-mock-title">Deploy Settings</span>
              <div class="dokploy-pills">
                <span class="dk-pill on">● Autodeploy: ACTIVADO</span>
                <span class="dk-pill">○ Clean Cache: Apagado</span>
              </div>
            </div>

            <div class="dokploy-mock-header" style="border-top: 1px solid #1e293b; padding-top: 12px;">
              <span class="dokploy-mock-title">Provider → Pestaña 🐙 Github</span>
              <div class="dokploy-pills">
                <span class="dk-pill off">○ Enable Submodules: APAGADO (OFF)</span>
              </div>
            </div>

            <div class="dk-grid mb-12">
              <div class="dk-field"><span>Github Account</span><strong>${escapeHtml(state.ghAppAccount)}</strong></div>
              <div class="dk-field"><span>Repository</span><strong>${escapeHtml(state.ghAppRepo)}</strong></div>
              <div class="dk-field"><span>Branch</span><strong>${escapeHtml(state.ghAppBranch)}</strong></div>
              <div class="dk-field"><span>Build Path</span><strong>/</strong></div>
              <div class="dk-field"><span>Trigger Type</span><strong>On Push</strong></div>
              <div class="dk-field"><span>Watch Paths</span><strong>src/**, Dockerfile</strong></div>
            </div>

            <div class="dokploy-mock-header" style="border-top: 1px solid #1e293b; padding-top: 12px;">
              <span class="dokploy-mock-title">Build Type</span>
            </div>
            <div class="dk-grid">
              <div class="dk-field"><span>Build Type</span><strong>● Dockerfile</strong></div>
              <div class="dk-field"><span>Docker File</span><strong>Dockerfile</strong></div>
              <div class="dk-field"><span>Docker Context Path</span><strong>(dejar vacío / default: .)</strong></div>
            </div>
          </div>
        </div>
      </div>

      <!-- PASO 3: PESTAÑA ENVIRONMENT (CONECTANDO LAS PIEZAS SEPARADAS) -->
      <div class="step-card">
        <div class="step-header"><span class="step-num">Paso 3 (Conexión)</span><h3>Pestaña <code>Environment</code> en <code>${escapeHtml(appServiceName)}</code> (Uniendo las piezas separadas)</h3></div>
        <div class="step-body">
          <p class="mb-8">Aquí es donde le dices al contenedor de Traccar dónde vive la Base de Datos separada${state.ghFrontendMode === "separate-service" ? ", tu Frontend separado" : ""}${state.ghExtraServiceMode !== "none" ? " y tu servicio externo de reenvío" : ""}:</p>
          <div class="code-toolbar">
            <span>🔒 Caja 1: <code>Environment Settings</code></span>
            <button type="button" class="btn btn-copy" id="btnCopyGhAppEnv">📋 Copiar Environment Settings</button>
          </div>
          <pre class="code-block mb-12"><code id="codeGhAppEnv">${escapeHtml(envSettingsBlock)}</code></pre>

          <div class="code-toolbar">
            <span>🏗️ Caja 2: <code>Build-time Arguments</code></span>
            ${state.ghFrontendMode === "integrated-custom-repo" ? `<button type="button" class="btn btn-copy" id="btnCopyGhBuildArgs">📋 Copiar Build Args</button>` : ""}
          </div>
          <pre class="code-block"><code>${escapeHtml(buildArgsBlock)}</code></pre>
          <p class="mt-12">Haz clic en <strong>Save</strong>.</p>
        </div>
      </div>

      <!-- PASO EXTRA FRONTEND SEPARADO SI APLICA -->
      ${separateFrontendStepHtml}

      <!-- PASO 4: DOMAINS -->
      ${domainsSectionHtml}

      <!-- PASO 5: ADVANCED (VOLUMES Y PORTS) -->
      <div class="step-card">
        <div class="step-header"><span class="step-num">Paso 5 (Advanced)</span><h3>Pestaña <code>Advanced</code> en <code>${escapeHtml(appServiceName)}</code> → Volúmenes Separados y Puertos GPS</h3></div>
        <div class="step-body">
          ${buildAdvancedMountsAndPortsHtml(slug, !isHttpsDomain, defaultWebPort, sampleProtos)}
          <div class="alert alert-success mt-12">
            🚀 <strong>¡Arquitectura 100% desacoplada lista!</strong> Pulsa <strong>Deploy</strong> en <code>${escapeHtml(appServiceName)}</code>. Puedes hacer <code>git push</code>, reiniciar o reconstruir el contenedor de Traccar cuantas veces quieras y tu Base de Datos (y demás servicios separados) seguirán corriendo intactos por su cuenta.
          </div>
        </div>
      </div>
    `;

    document.getElementById("btnCopyGitFirstPush").addEventListener("click", () => {
      copyText(gitPushFirstTime, "Comandos Git copiados");
    });
    document.getElementById("btnCopyGhAppEnv").addEventListener("click", () => {
      copyText(envSettingsBlock, "Environment Settings copiado");
    });
    const btnArgs = document.getElementById("btnCopyGhBuildArgs");
    if (btnArgs) {
      btnArgs.addEventListener("click", () => {
        copyText(buildArgsBlock, "Build-time Arguments copiados");
      });
    }
  }

  function renderInst1HttpsView() {
    const dom = (state.inst1Domain.trim() || "gps1.tudominio.com").replace(/^https?:\/\//, "");
    const ip = state.inst1Ip.trim() || "161.97.138.93";

    document.getElementById("inst1HttpsSteps").innerHTML = `
      <div class="step-card">
        <div class="step-header"><span class="step-num">Paso 1</span><h3>Crear Registro DNS Tipo A</h3></div>
        <div class="step-body">
          <p>En el panel donde compraste tu dominio (Cloudflare, Namecheap, GoDaddy...), agrega este registro:</p>
          <div class="kv-grid">
            <div class="kv-box"><small>Tipo</small><strong>A</strong></div>
            <div class="kv-box"><small>Host / Nombre</small><strong>${escapeHtml(dom)}</strong></div>
            <div class="kv-box"><small>Valor / IPv4</small><strong>${escapeHtml(ip)}</strong></div>
            <div class="kv-box"><small>Proxy Cloudflare</small><strong>Gris (DNS Only)</strong></div>
          </div>
        </div>
      </div>

      <div class="step-card">
        <div class="step-header"><span class="step-num">Paso 2</span><h3>Agregar el Dominio en Dokploy (<code>Plataforma GPS</code> → <code>traccar-gps</code>)</h3></div>
        <div class="step-body">
          <p>Entra a Dokploy (<code>http://${escapeHtml(ip)}:3000</code>) → Proyecto <strong>Plataforma GPS</strong> → Servicio <strong>traccar-gps</strong> → pestaña <strong>Domains</strong> → <strong>Add Domain</strong>:</p>
          <div class="kv-grid">
            <div class="kv-box"><small>Service Name</small><strong>traccar</strong></div>
            <div class="kv-box"><small>Host</small><strong>${escapeHtml(dom)}</strong></div>
            <div class="kv-box"><small>Container Port</small><strong>8082</strong></div>
            <div class="kv-box"><small>HTTPS</small><strong>ON (Let's Encrypt)</strong></div>
          </div>
        </div>
      </div>

      <div class="step-card">
        <div class="step-header"><span class="step-num">Paso 3</span><h3>Actualizar <code>PUBLIC_WEB_URL</code> y redesplegar</h3></div>
        <div class="step-body">
          <ol class="instruction-list">
            <li>En la pestaña <strong>Environment</strong> de <code>traccar-gps</code>, actualiza esta línea:
              <pre class="code-block mt-12"><code>PUBLIC_WEB_URL=https://${escapeHtml(dom)}</code></pre>
            </li>
            <li><em>(Recomendado)</em> En el Compose File, quita la línea <code>- "8082:8082"</code> para obligar a que todo acceso web entre cifrado por HTTPS.</li>
            <li>Guarda y pulsa <strong>Deploy</strong>. Verifica abriendo <code>https://${escapeHtml(dom)}/api/health</code> (debe decir <code>OK</code>).</li>
          </ol>
        </div>
      </div>
    `;
  }

  function renderCicdView() {
    const composePath =
      state.cicdTarget === "1"
        ? "./despliegues/03-dokploy/docker-compose.dokploy.yml"
        : "./despliegues/03-dokploy/docker-compose.db-aparte.yml";
    const ghUser = state.cicdGithubUser.trim() || "joseph19993d";
    const ghRepo = state.cicdRepoName.trim() || "traccar-lab2.1";

    const gitmodulesText = `[submodule "traccar-web"]\n\tpath = traccar-web\n\turl = https://github.com/traccar/traccar-web.git\n\tbranch = master\n\tignore = all`;
    const gitPushCmds = `git add .gitmodules despliegues/03-dokploy/\ngit commit -m "chore: fix submodule url and enable dockerfile build for Dokploy CI/CD"\ngit push origin master`;

    document.getElementById("cicdStepsOutput").innerHTML = `
      <div class="alert alert-success mb-12">
        💡 <strong>Nota:</strong> Esta sección es solo si decidiste usar un servicio tipo <strong>Compose</strong> en Dokploy. Si en cambio prefieres usar un servicio tipo <strong>Application</strong> con <code>Build Type: Dockerfile</code> (como tus capturas), usa la pestaña de arriba <strong>"🐙 GitHub + Dockerfile (Modo Application)"</strong> que es aún más directa y no requiere tocar <code>.gitmodules</code>.
      </div>
      <div class="step-card">
        <div class="step-header"><span class="step-num">Paso 1</span><h3>Corregir <code>.gitmodules</code> en tu PC (una sola vez)</h3></div>
        <div class="step-body">
          <p class="mb-8">Reemplaza el contenido del archivo <code>.gitmodules</code> en la raíz de tu repo por la URL absoluta oficial para que Dokploy Compose no falle al clonar:</p>
          <pre class="code-block"><code>${escapeHtml(gitmodulesText)}</code></pre>
          <p class="mt-12 mb-8">Y en <code>${escapeHtml(composePath)}</code> asegúrate de comentar <code># image: traccar/traccar:latest</code> y dejar descomentado el bloque <code>build:</code>. Luego sube a GitHub:</p>
          <pre class="code-block"><code>${escapeHtml(gitPushCmds)}</code></pre>
        </div>
      </div>

      <div class="step-card">
        <div class="step-header"><span class="step-num">Paso 2</span><h3>Conectar GitHub en Dokploy Compose y Activar <code>Auto Deploy</code></h3></div>
        <div class="step-body">
          <ol class="instruction-list">
            <li>En Dokploy → menú lateral <strong>Settings</strong> → <strong>Git</strong> → <strong>GitHub</strong> → <strong>Create GitHub App</strong> y autoriza a <code>${escapeHtml(ghUser)}/${escapeHtml(ghRepo)}</code>.</li>
            <li>Entra a tu servicio Compose en Dokploy → pestaña <strong>General</strong> → cambia <strong>Provider</strong> de <code>Raw</code> a <strong><code>GitHub</code></strong>:</li>
          </ol>
          <div class="kv-grid">
            <div class="kv-box"><small>GitHub Account</small><strong>${escapeHtml(ghUser)}</strong></div>
            <div class="kv-box"><small>Repository</small><strong>${escapeHtml(ghRepo)}</strong></div>
            <div class="kv-box"><small>Branch</small><strong>master</strong></div>
            <div class="kv-box"><small>Compose Path</small><strong>${escapeHtml(composePath)}</strong></div>
          </div>
          <ol class="instruction-list" start="3">
            <li>Activa el interruptor <strong>Auto Deploy</strong>, pulsa <strong>Save</strong> y haz un primer <strong>Deploy</strong> manual.</li>
          </ol>
        </div>
      </div>
    `;
  }

  // Renderizar pestaña principal: MotoTrack GPS (Opción A: 3 Servicios / Opción B: Compose)
  function renderMototrackTab() {
    const isOptA = state.mtArchMode === "option-a";
    const domainClean = (state.mtDomain.trim() || "gps.tudominio.com").replace(/^https?:\/\//, "").replace(/\/+$/, "");
    const publicUrl = `${state.mtUseHttps ? "https" : "http"}://${domainClean}`;
    const dbService = state.mtDbServiceName.trim() || "mototrack-db";
    const dbName = state.mtDbName.trim() || "mototrack";
    const dbUser = state.mtDbUser.trim() || "mototrack_user";
    const dbPass = state.mtDbPass.trim() || "CambiaEstaClave";
    const backendName = state.mtBackendServiceName.trim() || "mototrack-backend";
    const frontendName = state.mtFrontendServiceName.trim() || "mototrack-frontend";
    const repoName = state.mtRepo.trim() || "traccar-lab2.1";
    const branchName = state.mtBranch.trim() || "master";
    const ghAccount = state.mtGithubAccount.trim() || "github 1";
    const vpsIp = state.mtVpsIp.trim() || "161.97.138.93";

    const dbUrlPlaceholder = `postgresql://${dbUser}:${dbPass}@<INTERNAL_HOST_DE_${dbService.toUpperCase().replace(/-/g, "_")}>:5432/${dbName}`;
    const effectiveDbUrl = state.mtDbInternalUrl.trim() || dbUrlPlaceholder;
    const backendHostPlaceholder = `<APP_NAME_INTERNO_DE_${backendName.toUpperCase().replace(/-/g, "_")}>`;
    const effectiveBackendHost = state.mtBackendInternalHost.trim() || backendHostPlaceholder;

    // Progreso (5 pasos)
    const totalMtSteps = 5;
    const doneMtCount = [1, 2, 3, 4, 5].filter((i) => Boolean(state.mtCompletedSteps[i])).length;
    const mtPct = Math.round((doneMtCount / totalMtSteps) * 100);
    document.getElementById("mtProgressTitle").textContent = `Progreso MotoTrack GPS: ${doneMtCount} de ${totalMtSteps} pasos completados`;
    document.getElementById("mtProgressPercent").textContent = `${mtPct}%`;
    document.getElementById("mtProgressBarFill").style.width = `${mtPct}%`;

    // Diagrama de arquitectura vivo
    const nodes = [
      `<div class="arch-node db-node">
        <small>Servicio 1: Database</small>
        <strong>🗄️ ${escapeHtml(dbService)} (PostgreSQL)</strong>
        <p>BD separada (<code>${escapeHtml(dbName)}</code>) sin puerto externo.<br/>Backups diarios independientes.</p>
      </div>`
    ];
    if (isOptA) {
      nodes.push(
        `<div class="arch-node">
          <small>Servicio 2: Application Backend</small>
          <strong>⚙️ ${escapeHtml(backendName)}</strong>
          <p>Path: <code>/plataforma-gps/backend</code><br/>Watch: <code>plataforma-gps/backend/**</code><br/>Puerto interno: <code>4000</code></p>
        </div>`,
        `<div class="arch-node fe-node">
          <small>Servicio 3: Application Frontend</small>
          <strong>🎨 ${escapeHtml(frontendName)} (Nginx)</strong>
          <p>Path: <code>/plataforma-gps/frontend</code><br/>DNS dinámico <code>127.0.0.11</code><br/>Dominio: <code>${escapeHtml(publicUrl)}</code></p>
        </div>`
      );
    } else {
      nodes.push(
        `<div class="arch-node">
          <small>Servicio 2: Compose</small>
          <strong>📦 ${escapeHtml(backendName)} + frontend</strong>
          <p><code>plataforma-gps/docker-compose.dokploy.yml</code><br/>Red privada <code>dokploy-network</code><br/>Dominio: <code>${escapeHtml(publicUrl)}</code></p>
        </div>`
      );
    }
    nodes.push(
      `<div class="arch-node ext-node">
        <small>Servidor GPS Existente</small>
        <strong>🛰️ Traccar (${escapeHtml(state.mtTraccarMode)})</strong>
        <p>URL: <code>${escapeHtml(state.mtTraccarUrl)}</code><br/>Intacto y separado de MotoTrack.</p>
      </div>`
    );
    document.getElementById("mtArchitectureDiagram").innerHTML = `<div class="arch-flow">${nodes.join("")}</div>`;

    const backendEnvLines = [
      `PORT=4000`,
      `NODE_ENV=production`,
      `DATABASE_URL=${effectiveDbUrl}`,
      `DATABASE_SSL=false`,
      `JWT_SECRET=${state.mtJwtSecret.trim() || "REEMPLAZA_CLAVE_LARGA_1"}`,
      `JWT_REFRESH_SECRET=${state.mtJwtRefreshSecret.trim() || "REEMPLAZA_CLAVE_LARGA_2"}`,
      `CORS_ORIGIN=${publicUrl}`,
      `PUBLIC_URL=${publicUrl}`,
      `TRACCAR_MODE=${state.mtTraccarMode}`,
      `TRACCAR_URL=${state.mtTraccarUrl.trim() || "http://161.97.138.93:8082"}`,
      `TRACCAR_TOKEN=${state.mtTraccarToken.trim()}`,
      `SIMULATOR_AUTO_START=${state.mtSimAutoStart ? "true" : "false"}`
    ];
    const backendEnvBlock = backendEnvLines.join("\n");
    const frontendEnvBlock = `BACKEND_UPSTREAM=http://${effectiveBackendHost}:4000`;
    const psVerifyBlock = [
      `# 1. Validar salud y que este conectado a PostgreSQL separado:`,
      `(Invoke-WebRequest "${publicUrl}/api/v1/health").Content`,
      ``,
      `# 2. Validar Swagger UI en HTTPS:`,
      `Start-Process "${publicUrl}/docs"`
    ].join("\n");
    const traccarWatchPaths = [
      `src/**`,
      `schema/**`,
      `templates/**`,
      `setup/**`,
      `build.gradle`,
      `Dockerfile`
    ].join("\n");

    const stepChk = (n) => {
      const checked = Boolean(state.mtCompletedSteps[n]);
      return `
        <label class="step-check">
          <input type="checkbox" class="mt-step-chk" data-mt-step="${n}" ${checked ? "checked" : ""} />
          <span class="step-num">Paso ${n}</span>
        </label>
      `;
    };
    const doneCls = (n) => (state.mtCompletedSteps[n] ? "completed" : "");

    const step2Html = isOptA
      ? `
        <article class="step-card ${doneCls(2)}">
          <div class="step-header">
            ${stepChk(2)}
            <div class="step-title-wrap">
              <h3>Crear Application Backend (<code>${escapeHtml(backendName)}</code>)</h3>
              <span class="step-tag">GitHub + Watch Paths</span>
            </div>
          </div>
          <div class="step-body">
            <ol class="instruction-list">
              <li>En <strong>${escapeHtml(state.mtProjectName)}</strong> → <strong>Create Service → Application</strong> → Name: <code>${escapeHtml(backendName)}</code>.</li>
              <li>En la pestaña <strong>General</strong>, configúralo así:</li>
            </ol>
            <div class="dokploy-mock">
              <div class="dokploy-mock-header">
                <span class="dokploy-mock-title">Provider &amp; Build Type — Backend API</span>
                <div class="dokploy-pills">
                  <span class="dk-pill on">● Autodeploy: ON</span>
                  <span class="dk-pill off">○ Enable Submodules: OFF</span>
                </div>
              </div>
              <div class="dk-grid">
                <div class="dk-field"><span>Provider / Account</span><strong>Github · ${escapeHtml(ghAccount)}</strong></div>
                <div class="dk-field"><span>Repository / Branch</span><strong>${escapeHtml(repoName)} · ${escapeHtml(branchName)}</strong></div>
                <div class="dk-field"><span>Build Path</span><strong>/plataforma-gps/backend</strong></div>
                <div class="dk-field"><span>Watch Paths</span><strong>plataforma-gps/backend/**</strong></div>
                <div class="dk-field"><span>Build Type / Docker File</span><strong>Dockerfile · Dockerfile</strong></div>
                <div class="dk-field"><span>Domains</span><strong>(dejar vacío: entra por Frontend)</strong></div>
              </div>
            </div>
            ${!state.mtDbInternalUrl.trim() ? `<div class="alert alert-warning mt-12">💡 Aún no pegaste la <strong>Internal Connection URL</strong> de PostgreSQL en el Paso 1. Hazlo arriba o abajo para dejar <code>DATABASE_URL</code> listo sin editar a mano.</div>` : ""}
            <div class="code-toolbar mt-12">
              <span>🔑 Pestaña <code>Environment</code> de <code>${escapeHtml(backendName)}</code></span>
              <div class="code-actions">
                <button type="button" class="btn btn-xs" id="btnDownloadMtBackendEnv">⬇ Descargar .env</button>
                <button type="button" class="btn btn-copy" id="btnCopyMtBackendEnv">📋 Copiar Environment</button>
              </div>
            </div>
            <pre class="code-block"><code id="codeMtBackendEnv">${escapeHtml(backendEnvBlock)}</code></pre>
            <p class="mt-12">Pulsa <strong>Save</strong> y <strong>Deploy</strong>. Luego copia el <strong>App Name / Hostname interno</strong> que le asignó Dokploy y pégalo aquí:</p>
            <div class="input-with-btn mt-12">
              <input type="text" id="mtInlineBackendHost" value="${escapeHtml(state.mtBackendInternalHost)}" placeholder="Ej: mototrack-backend-abc123" />
            </div>
          </div>
        </article>
      `
      : `
        <article class="step-card ${doneCls(2)}">
          <div class="step-header">
            ${stepChk(2)}
            <div class="step-title-wrap">
              <h3>Crear Servicio Compose (<code>docker-compose.dokploy.yml</code>)</h3>
              <span class="step-tag">Compose + dokploy-network</span>
            </div>
          </div>
          <div class="step-body">
            <ol class="instruction-list">
              <li>En <strong>${escapeHtml(state.mtProjectName)}</strong> → <strong>Create Service → Compose</strong> → Name: <code>${escapeHtml(backendName)}</code>.</li>
              <li>En <strong>General → Provider</strong> elige <strong>GitHub</strong>:</li>
            </ol>
            <div class="kv-grid">
              <div class="kv-box"><small>Account / Repo</small><strong>${escapeHtml(ghAccount)} · ${escapeHtml(repoName)}</strong></div>
              <div class="kv-box"><small>Branch</small><strong>${escapeHtml(branchName)}</strong></div>
              <div class="kv-box"><small>Compose Path</small><strong>plataforma-gps/docker-compose.dokploy.yml</strong></div>
              <div class="kv-box"><small>Autodeploy</small><strong>ON</strong></div>
            </div>
            <div class="code-toolbar mt-12">
              <span>🔑 Pestaña <code>Environment</code> del Compose</span>
              <div class="code-actions">
                <button type="button" class="btn btn-xs" id="btnDownloadMtBackendEnv">⬇ Descargar .env</button>
                <button type="button" class="btn btn-copy" id="btnCopyMtBackendEnv">📋 Copiar Environment</button>
              </div>
            </div>
            <pre class="code-block"><code id="codeMtBackendEnv">${escapeHtml(backendEnvBlock)}</code></pre>
            <p class="mt-12">Pulsa <strong>Save</strong> y <strong>Deploy</strong>.</p>
          </div>
        </article>
      `;

    const step3Html = isOptA
      ? `
        <article class="step-card ${doneCls(3)}">
          <div class="step-header">
            ${stepChk(3)}
            <div class="step-title-wrap">
              <h3>Crear Application Frontend (<code>${escapeHtml(frontendName)}</code>) + Dominio</h3>
              <span class="step-tag">Nginx DNS Dinámico</span>
            </div>
          </div>
          <div class="step-body">
            <ol class="instruction-list">
              <li>En tu DNS crea un registro <strong>Tipo A</strong> de <code>${escapeHtml(domainClean)}</code> apuntando a <code>${escapeHtml(vpsIp)}</code> <em>(nube gris si usas Cloudflare)</em>.</li>
              <li>En <strong>${escapeHtml(state.mtProjectName)}</strong> → <strong>Create Service → Application</strong> → Name: <code>${escapeHtml(frontendName)}</code>.</li>
            </ol>
            <div class="dokploy-mock">
              <div class="dokploy-mock-header">
                <span class="dokploy-mock-title">Provider, Build Type &amp; Domains — Frontend Web</span>
                <div class="dokploy-pills">
                  <span class="dk-pill on">● Autodeploy: ON</span>
                  <span class="dk-pill on">● DNS dinámico: 127.0.0.11</span>
                </div>
              </div>
              <div class="dk-grid">
                <div class="dk-field"><span>Repository / Branch</span><strong>${escapeHtml(repoName)} · ${escapeHtml(branchName)}</strong></div>
                <div class="dk-field"><span>Build Path</span><strong>/plataforma-gps/frontend</strong></div>
                <div class="dk-field"><span>Watch Paths</span><strong>plataforma-gps/frontend/**</strong></div>
                <div class="dk-field"><span>Build Type / Docker File</span><strong>Dockerfile · Dockerfile</strong></div>
                <div class="dk-field"><span>Domain Host</span><strong>${escapeHtml(domainClean)}</strong></div>
                <div class="dk-field"><span>Container Port / HTTPS</span><strong>80 · ${state.mtUseHttps ? "ON (Let's Encrypt)" : "OFF"}</strong></div>
              </div>
            </div>
            <div class="code-toolbar mt-12">
              <span>🔗 Pestaña <code>Environment</code> de <code>${escapeHtml(frontendName)}</code> (sin barra <code>/</code> al final)</span>
              <button type="button" class="btn btn-copy" id="btnCopyMtFrontendEnv">📋 Copiar BACKEND_UPSTREAM</button>
            </div>
            <pre class="code-block"><code id="codeMtFrontendEnv">${escapeHtml(frontendEnvBlock)}</code></pre>
            <p class="mt-12">Pulsa <strong>Save</strong> y <strong>Deploy</strong>. Nginx redirige <code>/api/</code>, <code>/docs</code> y <code>/ws</code> al backend y re-resuelve su IP cada 10s tras cada actualización (cero <code>502</code>).</p>
          </div>
        </article>
      `
      : `
        <article class="step-card ${doneCls(3)}">
          <div class="step-header">
            ${stepChk(3)}
            <div class="step-title-wrap">
              <h3>Configurar Dominio HTTPS en el Compose</h3>
              <span class="step-tag">Domains</span>
            </div>
          </div>
          <div class="step-body">
            <ol class="instruction-list">
              <li>En tu DNS crea un registro <strong>Tipo A</strong> de <code>${escapeHtml(domainClean)}</code> apuntando a <code>${escapeHtml(vpsIp)}</code>.</li>
              <li>En el servicio Compose → pestaña <strong>Domains → Add Domain</strong>:</li>
            </ol>
            <div class="kv-grid">
              <div class="kv-box"><small>Service Name</small><strong>frontend</strong></div>
              <div class="kv-box"><small>Host</small><strong>${escapeHtml(domainClean)}</strong></div>
              <div class="kv-box"><small>Path / Container Port</small><strong>/ · 80</strong></div>
              <div class="kv-box"><small>HTTPS</small><strong>${state.mtUseHttps ? "ON (Let's Encrypt)" : "OFF"}</strong></div>
            </div>
          </div>
        </article>
      `;

    document.getElementById("mtRenderedGuide").innerHTML = `
      <!-- PASO 1: POSTGRESQL SEPARADO -->
      <article class="step-card ${doneCls(1)}">
        <div class="step-header">
          ${stepChk(1)}
          <div class="step-title-wrap">
            <h3>Crear Database → PostgreSQL Separado (<code>${escapeHtml(dbService)}</code>)</h3>
            <span class="step-tag">BD Independiente</span>
          </div>
        </div>
        <div class="step-body">
          <ol class="instruction-list">
            <li>En Dokploy entra o crea el proyecto <strong>${escapeHtml(state.mtProjectName)}</strong> → <strong>Create Service → Database → PostgreSQL</strong>.</li>
            <li>Completa estos campos y deja <strong>External Port vacío</strong> (solo red interna):</li>
          </ol>
          <div class="kv-grid">
            <div class="kv-box"><small>Name</small><strong>${escapeHtml(dbService)}</strong></div>
            <div class="kv-box"><small>Database Name</small><strong>${escapeHtml(dbName)}</strong></div>
            <div class="kv-box"><small>Database User</small><strong>${escapeHtml(dbUser)}</strong></div>
            <div class="kv-box"><small>Database Password</small><strong>${escapeHtml(dbPass)}</strong></div>
          </div>
          <ol class="instruction-list" start="3">
            <li>Pulsa <strong>Deploy</strong> y espera a que esté en verde. *(Recomendado: activa backups diarios en la pestaña <strong>Backups</strong>).*</li>
            <li>Copia la <strong>Internal Connection URL</strong> y pégala aquí abajo para actualizar <code>DATABASE_URL</code> automáticamente:</li>
          </ol>
          <div class="input-with-btn mt-12">
            <input type="text" id="mtInlineDbUrl" value="${escapeHtml(state.mtDbInternalUrl)}" placeholder="postgresql://${escapeHtml(dbUser)}:CLAVE@${escapeHtml(dbService)}-xxxxx:5432/${escapeHtml(dbName)}" />
          </div>
        </div>
      </article>

      ${step2Html}
      ${step3Html}

      <!-- PASO 4: VERIFICACIÓN POST-DESPLIEGUE -->
      <article class="step-card ${doneCls(4)}">
        <div class="step-header">
          ${stepChk(4)}
          <div class="step-title-wrap">
            <h3>Verificar Salud, PostgreSQL, Swagger y Seguridad Inicial</h3>
            <span class="step-tag">Checklist Final</span>
          </div>
        </div>
        <div class="step-body">
          <div class="code-toolbar">
            <span>💻 Windows PowerShell — Probar MotoTrack en producción</span>
            <button type="button" class="btn btn-copy" id="btnCopyMtPs">📋 Copiar PowerShell</button>
          </div>
          <pre class="code-block mb-12"><code>${escapeHtml(psVerifyBlock)}</code></pre>
          <div class="alert alert-success">
            ✅ <strong>Qué debes confirmar:</strong><br/>
            1. <code>/api/v1/health</code> responde <code>"status": "ok"</code> y <strong><code>"databaseEngine": "postgres"</code></strong>.<br/>
            2. En <code>${escapeHtml(publicUrl)}</code> ves el indicador verde <strong>En vivo (WS)</strong> tras iniciar sesión.<br/>
            3. Cambia de inmediato la contraseña demo de <code>admin@mototrack.gps</code> (<code>Admin1234!</code>) desde <strong>Mi perfil</strong>.
          </div>
        </div>
      </article>

      <!-- PASO 5: PROTEGER TRACCAR JAVA -->
      <article class="step-card ${doneCls(5)}">
        <div class="step-header">
          ${stepChk(5)}
          <div class="step-title-wrap">
            <h3>Aislar <code>Watch Paths</code> en tu Traccar Java Existente</h3>
            <span class="step-tag">Opcional pero Recomendado</span>
          </div>
        </div>
        <div class="step-body">
          <p class="mb-8">Si tu aplicación Java de Traccar en Dokploy usa <strong>GitHub Autodeploy</strong> sobre este mismo repo, agrega estas rutas en sus <strong>Watch Paths</strong> para que NO se recompile Java cuando hagas cambios en <code>plataforma-gps/</code>:</p>
          <div class="code-toolbar">
            <span>🛡️ Watch Paths para el servicio Java Traccar</span>
            <button type="button" class="btn btn-copy" id="btnCopyMtTraccarWp">📋 Copiar Watch Paths</button>
          </div>
          <pre class="code-block"><code>${escapeHtml(traccarWatchPaths)}</code></pre>
        </div>
      </article>
    `;

    // Bindings dinámicos de la guía MotoTrack
    document.querySelectorAll(".mt-step-chk").forEach((chk) => {
      chk.addEventListener("change", (e) => {
        const sid = e.target.dataset.mtStep;
        state.mtCompletedSteps[sid] = e.target.checked;
        e.target.closest(".step-card").classList.toggle("completed", e.target.checked);
        const done = [1, 2, 3, 4, 5].filter((i) => Boolean(state.mtCompletedSteps[i])).length;
        const pct = Math.round((done / totalMtSteps) * 100);
        document.getElementById("mtProgressTitle").textContent = `Progreso MotoTrack GPS: ${done} de ${totalMtSteps} pasos completados`;
        document.getElementById("mtProgressPercent").textContent = `${pct}%`;
        document.getElementById("mtProgressBarFill").style.width = `${pct}%`;
        saveState();
      });
    });

    const inlineDbUrl = document.getElementById("mtInlineDbUrl");
    if (inlineDbUrl) {
      inlineDbUrl.addEventListener("input", (e) => {
        state.mtDbInternalUrl = e.target.value;
        document.getElementById("mtDbInternalUrl").value = state.mtDbInternalUrl;
        const nextUrl = state.mtDbInternalUrl.trim() || dbUrlPlaceholder;
        const updatedEnv = backendEnvLines.map((l) => (l.startsWith("DATABASE_URL=") ? `DATABASE_URL=${nextUrl}` : l)).join("\n");
        const codeEl = document.getElementById("codeMtBackendEnv");
        if (codeEl) codeEl.textContent = updatedEnv;
        saveState();
      });
    }

    const inlineBackendHost = document.getElementById("mtInlineBackendHost");
    if (inlineBackendHost) {
      inlineBackendHost.addEventListener("input", (e) => {
        state.mtBackendInternalHost = e.target.value;
        document.getElementById("mtBackendInternalHost").value = state.mtBackendInternalHost;
        const nextHost = state.mtBackendInternalHost.trim() || backendHostPlaceholder;
        const codeEl = document.getElementById("codeMtFrontendEnv");
        if (codeEl) codeEl.textContent = `BACKEND_UPSTREAM=http://${nextHost}:4000`;
        saveState();
      });
    }

    document.getElementById("btnCopyMtBackendEnv").addEventListener("click", () => {
      const txt = document.getElementById("codeMtBackendEnv").textContent;
      copyText(txt, "Environment del Backend copiado");
    });
    document.getElementById("btnDownloadMtBackendEnv").addEventListener("click", () => {
      const txt = document.getElementById("codeMtBackendEnv").textContent;
      downloadFile(".env.mototrack-backend", txt);
    });
    const btnFe = document.getElementById("btnCopyMtFrontendEnv");
    if (btnFe) {
      btnFe.addEventListener("click", () => {
        const txt = document.getElementById("codeMtFrontendEnv").textContent;
        copyText(txt, "BACKEND_UPSTREAM copiado");
      });
    }
    document.getElementById("btnCopyMtPs").addEventListener("click", () => {
      copyText(psVerifyBlock, "Comandos PowerShell copiados");
    });
    document.getElementById("btnCopyMtTraccarWp").addEventListener("click", () => {
      copyText(traccarWatchPaths, "Watch Paths de Traccar copiados");
    });
  }

  function renderAll() {
    const { conflictIds } = validatePorts();
    renderMototrackTab();
    renderProtocolsList(conflictIds);
    updateOutputsOnly();
    renderGithubDockerfileTab();
    renderInst1HttpsView();
    renderCicdView();
  }

  function bindEvents() {
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        state.activeMode = tab.dataset.mode;
        syncInputsFromState();
        saveState();
      });
    });

    document.querySelectorAll("[data-instance-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        applyInstanceNumber(parseInt(btn.dataset.instancePreset, 10));
      });
    });

    document.getElementById("instanceNum").addEventListener("change", (e) => {
      applyInstanceNumber(e.target.value);
    });

    // Cuando cambia la instancia en la pestaña GitHub + Dockerfile, actualizar valores sugeridos
    document.getElementById("ghAppInstance").addEventListener("change", (e) => {
      const n = parseInt(e.target.value, 10) || 2;
      state.ghAppInstance = String(n);
      const wp = n === 1 ? 8082 : 8081 + n;
      state.ghAppServiceName = `traccar-app-${n}`;
      state.ghAppDbServiceName = `traccar-db-${n}`;
      if (state.ghAppUrl.startsWith("http://161.97.138.93:")) {
        state.ghAppUrl = `http://161.97.138.93:${wp}`;
      }
      state.ghAppDbName = n === 1 ? "traccar" : `traccar${n}`;
      state.ghAppDbUser = n === 1 ? "traccar" : `traccar${n}`;
      syncInputsFromState();
      renderGithubDockerfileTab();
      saveState();
    });

    // Radios ghDbMode (Dónde está la BD separada)
    document.querySelectorAll('input[name="ghDbMode"]').forEach((r) => {
      r.addEventListener("change", (e) => {
        state.ghDbMode = e.target.value;
        syncInputsFromState();
        renderGithubDockerfileTab();
        saveState();
      });
    });

    document.getElementById("ghAppDbEngine").addEventListener("change", (e) => {
      state.ghAppDbEngine = e.target.value;
      state.ghAppDbPort = e.target.value === "mysql" ? 3306 : 5432;
      syncInputsFromState();
      renderGithubDockerfileTab();
      saveState();
    });

    document.getElementById("ghAppDbSsl").addEventListener("change", (e) => {
      state.ghAppDbSsl = e.target.checked;
      renderGithubDockerfileTab();
      saveState();
    });

    document.getElementById("ghFrontendMode").addEventListener("change", (e) => {
      state.ghFrontendMode = e.target.value;
      syncInputsFromState();
      renderGithubDockerfileTab();
      saveState();
    });

    document.getElementById("ghExtraServiceMode").addEventListener("change", (e) => {
      state.ghExtraServiceMode = e.target.value;
      syncInputsFromState();
      renderGithubDockerfileTab();
      saveState();
    });

    document.getElementById("btnGenGhPass").addEventListener("click", () => {
      state.ghAppDbPass = generateSafePassword(18);
      document.getElementById("ghAppDbPass").value = state.ghAppDbPass;
      renderGithubDockerfileTab();
      saveState();
      showToast("🎲 Contraseña segura generada");
    });

    // Radios mtArchMode (Opción A vs Opción B)
    document.querySelectorAll('input[name="mtArchMode"]').forEach((r) => {
      r.addEventListener("change", (e) => {
        state.mtArchMode = e.target.value;
        syncInputsFromState();
        renderMototrackTab();
        saveState();
      });
    });

    document.getElementById("mtUseHttps").addEventListener("change", (e) => {
      state.mtUseHttps = e.target.checked;
      renderMototrackTab();
      saveState();
    });

    document.getElementById("mtSimAutoStart").addEventListener("change", (e) => {
      state.mtSimAutoStart = e.target.checked;
      renderMototrackTab();
      saveState();
    });

    document.getElementById("mtTraccarMode").addEventListener("change", (e) => {
      state.mtTraccarMode = e.target.value;
      renderMototrackTab();
      saveState();
    });

    document.getElementById("btnGenMtDbPass").addEventListener("click", () => {
      state.mtDbPass = generateSafePassword(20);
      document.getElementById("mtDbPass").value = state.mtDbPass;
      renderMototrackTab();
      saveState();
      showToast("🎲 Contraseña PostgreSQL generada");
    });

    document.getElementById("btnGenMtJwt").addEventListener("click", () => {
      state.mtJwtSecret = generateSafePassword(44);
      state.mtJwtRefreshSecret = generateSafePassword(44);
      document.getElementById("mtJwtSecret").value = state.mtJwtSecret;
      document.getElementById("mtJwtRefreshSecret").value = state.mtJwtRefreshSecret;
      renderMototrackTab();
      saveState();
      showToast("🎲 Nuevas claves JWT generadas");
    });

    const textBindings = [
      ["mtProjectName", "mtProjectName"],
      ["mtVpsIp", "mtVpsIp"],
      ["mtGithubAccount", "mtGithubAccount"],
      ["mtRepo", "mtRepo"],
      ["mtBranch", "mtBranch"],
      ["mtDomain", "mtDomain"],
      ["mtDbServiceName", "mtDbServiceName"],
      ["mtDbName", "mtDbName"],
      ["mtDbUser", "mtDbUser"],
      ["mtDbPass", "mtDbPass"],
      ["mtDbInternalUrl", "mtDbInternalUrl"],
      ["mtBackendServiceName", "mtBackendServiceName"],
      ["mtBackendInternalHost", "mtBackendInternalHost"],
      ["mtFrontendServiceName", "mtFrontendServiceName"],
      ["mtJwtSecret", "mtJwtSecret"],
      ["mtJwtRefreshSecret", "mtJwtRefreshSecret"],
      ["mtTraccarUrl", "mtTraccarUrl"],
      ["mtTraccarToken", "mtTraccarToken"],
      ["vpsIp", "vpsIp"],
      ["dokployPort", "dokployPort"],
      ["projectName", "projectName"],
      ["serviceSlug", "serviceSlug"],
      ["webHostPort", "webHostPort"],
      ["domainName", "domainName"],
      ["dbEngine", "dbEngine"],
      ["dbServiceName", "dbServiceName"],
      ["dbName", "dbName"],
      ["dbUser", "dbUser"],
      ["dbPassword", "dbPassword"],
      ["dbInternalHost", "dbInternalHost"],
      ["repoUrl", "repoUrl"],
      ["repoBranch", "repoBranch"],
      ["webRepoUrl", "webRepoUrl"],
      ["composeServiceName", "composeServiceName"],
      ["ghAppAccount", "ghAppAccount"],
      ["ghAppRepo", "ghAppRepo"],
      ["ghAppBranch", "ghAppBranch"],
      ["ghAppServiceName", "ghAppServiceName"],
      ["ghAppUrl", "ghAppUrl"],
      ["ghAppDbServiceName", "ghAppDbServiceName"],
      ["ghAppJavaRam", "ghAppJavaRam"],
      ["ghAppDbHost", "ghAppDbHost"],
      ["ghAppDbPort", "ghAppDbPort"],
      ["ghAppDbName", "ghAppDbName"],
      ["ghAppDbUser", "ghAppDbUser"],
      ["ghAppDbPass", "ghAppDbPass"],
      ["ghCustomWebRepo", "ghCustomWebRepo"],
      ["ghCustomWebBranch", "ghCustomWebBranch"],
      ["ghFrontendOrigin", "ghFrontendOrigin"],
      ["ghForwardTarget", "ghForwardTarget"],
      ["inst1Domain", "inst1Domain"],
      ["inst1Ip", "inst1Ip"],
      ["cicdTarget", "cicdTarget"],
      ["cicdGithubUser", "cicdGithubUser"],
      ["cicdRepoName", "cicdRepoName"]
    ];

    textBindings.forEach(([domId, key]) => {
      const el = document.getElementById(domId);
      el.addEventListener("input", (e) => {
        state[key] = e.target.value;
        saveState();
        if (key.startsWith("mt")) {
          renderMototrackTab();
          return;
        }
        updateOutputsOnly();
        renderGithubDockerfileTab();
        renderInst1HttpsView();
        renderCicdView();
      });
    });

    document.getElementById("keepWebPortOpen").addEventListener("change", (e) => {
      state.keepWebPortOpen = e.target.checked;
      updateOutputsOnly();
    });

    document.getElementById("enableMcp").addEventListener("change", (e) => {
      state.enableMcp = e.target.checked;
      updateOutputsOnly();
    });

    document.querySelectorAll('input[name="accessType"]').forEach((r) => {
      r.addEventListener("change", (e) => {
        state.accessType = e.target.value;
        syncInputsFromState();
        updateOutputsOnly();
      });
    });

    document.querySelectorAll('input[name="buildMode"]').forEach((r) => {
      r.addEventListener("change", (e) => {
        state.buildMode = e.target.value;
        syncInputsFromState();
        updateOutputsOnly();
      });
    });

    document.getElementById("btnGenPass").addEventListener("click", () => {
      state.dbPassword = generateSafePassword(18);
      document.getElementById("dbPassword").value = state.dbPassword;
      updateOutputsOnly();
      showToast("🎲 Nueva contraseña segura generada");
    });

    document.getElementById("btnSelectCommon").addEventListener("click", () => {
      state.protocols.forEach((p) => (p.enabled = Boolean(p.common)));
      renderAll();
    });
    document.getElementById("btnSelectAll").addEventListener("click", () => {
      state.protocols.forEach((p) => (p.enabled = true));
      renderAll();
    });
    document.getElementById("btnSelectNone").addEventListener("click", () => {
      state.protocols.forEach((p) => (p.enabled = false));
      renderAll();
    });

    document.getElementById("btnAddCustomProto").addEventListener("click", () => {
      const name = document.getElementById("customProtoName").value.trim();
      const internal = parseInt(document.getElementById("customProtoInternal").value, 10);
      const transport = document.getElementById("customProtoTransport").value;
      if (!name || !internal || internal < 5001 || internal > 5269) {
        showToast("⚠️ Ingresa nombre y puerto interno entre 5001 y 5269");
        return;
      }
      const id = name.toUpperCase().replace(/[^A-Z0-9]/g, "_").slice(0, 14) || `P${internal}`;
      const offset = calcPortOffset(state.instanceNum);
      state.protocols.push({
        id,
        name,
        internal,
        external: internal + offset,
        transport,
        enabled: true,
        common: false
      });
      document.getElementById("customProtoName").value = "";
      document.getElementById("customProtoInternal").value = "";
      renderAll();
      showToast(`➕ Protocolo ${name} añadido`);
    });

    document.querySelectorAll(".step-done-chk").forEach((chk) => {
      chk.addEventListener("change", (e) => {
        const id = e.target.dataset.stepId;
        state.completedSteps[id] = e.target.checked;
        e.target.closest(".step-card").classList.toggle("completed", e.target.checked);
        updateOutputsOnly();
      });
    });

    document.querySelectorAll(".btn-copy").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.dataset.copyTarget;
        const text = document.getElementById(targetId).textContent;
        copyText(text);
      });
    });

    document.getElementById("btnDownloadYaml").addEventListener("click", () => {
      downloadFile(`docker-compose.${sanitizeSlug(state.serviceSlug)}.yml`, generateComposeYaml());
    });
    document.getElementById("btnDownloadEnv").addEventListener("click", () => {
      downloadFile(`.env.${sanitizeSlug(state.serviceSlug)}`, generateEnvBlock());
    });

    document.getElementById("btnCopyClientText").addEventListener("click", () => {
      const ip = state.vpsIp.trim() || "161.97.138.93";
      const active = state.protocols.filter((p) => p.enabled);
      const lines = [
        `=== DATOS DE CONEXION PLATAFORMA GPS (${state.projectName}) ===`,
        `Panel Web: ${getPublicWebUrl()}`,
        `Servidor / IP para GPS: ${ip}`,
        `Zona Horaria del GPS: UTC (GMT+0)`,
        ``,
        `PUERTOS POR MARCA DE GPS:`
      ];
      active.forEach((p) => {
        if (p.isHttpApp) {
          lines.push(`- ${p.name}: http://${ip}:${p.external}`);
        } else {
          lines.push(`- ${p.name}: IP ${ip} | Puerto ${p.external} (${p.transport.toUpperCase()})`);
        }
      });
      copyText(lines.join("\n"), "Ficha del cliente copiada");
    });

    document.getElementById("btnReset").addEventListener("click", () => {
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(PREV_STORAGE_KEY);
      } catch (_) {}
      state.completedSteps = {};
      state.mtCompletedSteps = {};
      state.mtArchMode = "option-a";
      state.mtDbInternalUrl = "";
      state.mtBackendInternalHost = "";
      state.mtDbPass = generateSafePassword(20);
      state.mtJwtSecret = generateSafePassword(44);
      state.mtJwtRefreshSecret = generateSafePassword(44);
      state.dbInternalHost = "";
      state.domainName = "";
      state.accessType = "ip";
      state.buildMode = "github-dockerfile";
      state.dbEngine = "postgres";
      state.dbPassword = generateSafePassword(18);
      state.protocols = buildInitialProtocols(1000);
      applyInstanceNumber(2);
      showToast("↺ Valores restaurados por defecto");
    });
  }

  loadState();
  syncInputsFromState();
  bindEvents();
  renderAll();
})();
