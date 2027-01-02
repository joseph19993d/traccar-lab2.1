import cors from 'cors';
import express, { Express, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { env } from './config/env';
import { AppDatabase } from './db/database';
import { seedDatabase } from './db/seed';
import { createAdminRouter } from './routes/admin.routes';
import { createAlarmsRouter } from './routes/alarms.routes';
import { createAuthRouter } from './routes/auth.routes';
import { createBillingRouter, createN8nInboundRouter } from './routes/billing.routes';
import { createComplianceRouter } from './routes/compliance.routes';
import { createDevicesRouter } from './routes/devices.routes';
import { createNotificationsRouter } from './routes/notifications.routes';
import { createOsmAndRouter } from './routes/osmand.routes';
import { createTestRouter } from './routes/test.routes';
import { createWebhooksRouter } from './routes/webhooks.routes';
import { AlarmEngine } from './services/alarmEngine';
import { BillingScheduler } from './services/billingScheduler';
import { ComplianceScheduler } from './services/complianceScheduler';
import { GeocoderService } from './services/geocoderService';
import { GpsSimulator, PositionService } from './services/gpsSimulator';
import { Gt06Server } from './services/gt06Server';
import { LockScheduler } from './services/lockScheduler';
import { PicoPlacaService } from './services/picoPlacaService';
import { TraccarClient } from './services/traccarClient';
import { TraccarSyncService } from './services/traccarSyncService';
import { WebhookDispatcher } from './services/webhookDispatcher';
import { WsHub } from './services/wsHub';
import { buildOpenApiSpec } from './swagger/openapi';
import { asyncHandler } from './utils/asyncHandler';

export interface AppContext {
  app: Express;
  db: AppDatabase;
  wsHub: WsHub;
  traccarClient: TraccarClient;
  geocoder: GeocoderService;
  alarmEngine: AlarmEngine;
  positionService: PositionService;
  lockScheduler: LockScheduler;
  billingScheduler: BillingScheduler;
  complianceScheduler: ComplianceScheduler;
  picoPlacaService: PicoPlacaService;
  webhookDispatcher: WebhookDispatcher;
  simulator: GpsSimulator;
  traccarSync: TraccarSyncService;
  gt06Server: Gt06Server;
}

/**
 * Crea la aplicación Express completa con todas sus dependencias inyectadas.
 * Permite inicializar fácilmente tanto en producción (archivo SQLite / PostgreSQL) como en tests (:memory:).
 */
export async function createApp(options?: {
  dbPath?: string;
  databaseUrl?: string;
  skipSeed?: boolean;
  webhookSecret?: string;
  n8nWebhookSecret?: string;
  webhookFetch?: typeof fetch;
  complianceFetch?: typeof fetch;
  picoPlacaApiUrl?: string;
}): Promise<AppContext> {
  const db = new AppDatabase();
  if (options?.dbPath === ':memory:') {
    await db.init(':memory:');
  } else {
    await db.init({
      dbPath: options?.dbPath ?? env.DB_PATH,
      databaseUrl: options?.databaseUrl ?? (env.DATABASE_URL || undefined),
      databaseSsl: env.DATABASE_SSL,
    });
  }
  if (!options?.skipSeed) {
    await seedDatabase(db);
  }

  const wsHub = new WsHub();
  const webhookDispatcher = new WebhookDispatcher(db, options?.webhookFetch);
  const traccarClient = new TraccarClient();
  const geocoder = new GeocoderService();
  const alarmEngine = new AlarmEngine(db, wsHub, traccarClient, webhookDispatcher);
  const picoPlacaService = new PicoPlacaService(
    options?.complianceFetch,
    options?.picoPlacaApiUrl
  );
  const complianceScheduler = new ComplianceScheduler(
    db,
    alarmEngine,
    webhookDispatcher,
    picoPlacaService
  );
  alarmEngine.setMovementHook((p) => complianceScheduler.checkMovementRestriction(p));
  const positionService = new PositionService(db, geocoder, alarmEngine, wsHub);
  const lockScheduler = new LockScheduler(db, traccarClient, alarmEngine, wsHub);
  const billingScheduler = new BillingScheduler(
    db,
    traccarClient,
    alarmEngine,
    wsHub,
    webhookDispatcher
  );
  const simulator = new GpsSimulator(db, positionService);
  const traccarSync = new TraccarSyncService(db, traccarClient, positionService, alarmEngine);
  const gt06Server = new Gt06Server(db, positionService, alarmEngine);
  traccarClient.setDirectGt06Sender((deviceId, commandText) =>
    gt06Server.sendCommand(deviceId, commandText)
  );

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false, // Necesario para Swagger UI inline assets
    })
  );
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));

  // Swagger / OpenAPI 3.0.3
  const openApiSpec = buildOpenApiSpec(env.PUBLIC_URL || '/');
  app.get('/docs/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.get('/docs/openapi.yaml', (_req, res) => {
    res.setHeader('Content-Type', 'application/yaml; charset=utf-8');
    res.send(YAML.stringify(openApiSpec));
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec, { customSiteTitle: 'trackergpsX — Swagger API' }));

  // Salud del servidor
  app.get(
    '/api/v1/health',
    asyncHandler(async (_req, res) => {
      const traccar = await traccarClient.checkHealth();
      const usersCount = (await db.get<{ c: number }>('SELECT COUNT(*) AS c FROM users'))?.c || 0;
      const devicesCount = (await db.get<{ c: number }>('SELECT COUNT(*) AS c FROM devices'))?.c || 0;
      res.json({
        status: 'ok',
        service: 'mototrack-gps-api',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        databaseEngine: db.getEngine(),
        traccar,
        traccarSync: {
          running: traccarSync.isRunning(),
          webhookProtected: Boolean(
            options?.webhookSecret !== undefined
              ? options.webhookSecret
              : env.TRACCAR_WEBHOOK_SECRET
          ),
        },
        directReceivers: {
          osmandPath: '/osmand',
          osmandApiPath: '/api/v1/osmand',
          gt06Enabled: env.GT06_ENABLED,
          gt06Listening: gt06Server.isListening(),
          gt06Port: gt06Server.getPort() || env.GT06_PORT,
          gt06ConnectedDevices: gt06Server.getConnectedCount(),
        },
        simulatorRunning: simulator.isRunning(),
        wsClients: wsHub.getConnectedCount(),
        features: {
          showDemoAccounts: env.SHOW_DEMO_ACCOUNTS,
          clientSandbox: env.ALLOW_CLIENT_SANDBOX,
        },
        stats: { usersCount, devicesCount },
      });
    })
  );

  // Rutas REST API v1
  app.use('/api/v1/auth', createAuthRouter(db));
  app.use('/api/v1/admin', createAdminRouter(db, traccarSync));
  app.use(
    '/api/v1/billing',
    createBillingRouter(
      db,
      traccarClient,
      alarmEngine,
      wsHub,
      webhookDispatcher,
      billingScheduler
    )
  );
  app.use(
    '/api/v1/devices',
    createDevicesRouter(db, traccarClient, geocoder, alarmEngine, wsHub, webhookDispatcher)
  );
  app.use('/api/v1/alarms', createAlarmsRouter(db));
  app.use(
    '/api/v1/compliance',
    createComplianceRouter(db, picoPlacaService, complianceScheduler)
  );
  app.use('/api/v1/notifications', createNotificationsRouter(db));
  app.use(
    '/api/v1/webhooks/n8n',
    createN8nInboundRouter(
      db,
      traccarClient,
      alarmEngine,
      wsHub,
      webhookDispatcher,
      options?.n8nWebhookSecret
    )
  );
  const osmandRouter = createOsmAndRouter(db, positionService, alarmEngine);
  app.use('/osmand', osmandRouter);
  app.use('/api/v1/osmand', osmandRouter);
  app.use('/api/v1/webhooks', createWebhooksRouter(traccarSync, options?.webhookSecret));
  app.use('/api/v1/test', createTestRouter(db, positionService, alarmEngine, lockScheduler, simulator));

  // Redirección amigable en raíz hacia Swagger
  app.get('/', (_req, res) => {
    res.json({
      name: 'trackergpsX API',
      version: '1.0.0',
      docs: '/docs',
      openApiYaml: '/docs/openapi.yaml',
      health: '/api/v1/health',
      ws: '/ws?token=<JWT>',
    });
  });

  // 404 para rutas inexistentes
  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint no encontrado. Consulta /docs para ver la API disponible.' });
  });

  // Manejo global de errores
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]', err);
    res.status(500).json({ error: 'Error interno del servidor.' });
  });

  return {
    app,
    db,
    wsHub,
    traccarClient,
    geocoder,
    alarmEngine,
    positionService,
    lockScheduler,
    billingScheduler,
    complianceScheduler,
    picoPlacaService,
    webhookDispatcher,
    simulator,
    traccarSync,
    gt06Server,
  };
}
