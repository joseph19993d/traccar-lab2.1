import http from 'http';
import { createApp } from './app';
import { env } from './config/env';

async function main() {
  const ctx = await createApp();
  const server = http.createServer(ctx.app);

  // Adjuntar WebSocket en tiempo real (/ws?token=<JWT>)
  ctx.wsHub.attach(server);

  // Iniciar scheduler de bloqueo/desbloqueo programado por hora
  if (env.SCHEDULER_ENABLED) {
    ctx.lockScheduler.start(env.SCHEDULER_INTERVAL_MS);
    ctx.billingScheduler.start(15 * 60 * 1000);
    ctx.complianceScheduler.start(30 * 60 * 1000);
  }

  // Simulador automático opcional
  if (env.SIMULATOR_AUTO_START) {
    ctx.simulator.start(env.SIMULATOR_INTERVAL_MS);
  }

  // Servidor TCP GT06 nativo embebido (Concox VL03, Waygo/WanWay, GL06/Gnxys directo a trackergpsX)
  if (env.GT06_ENABLED) {
    await ctx.gt06Server.start(env.GT06_PORT);
  }

  // Sincronización automática periódica con Traccar real (opcional si todavía usas Traccar externo)
  if (env.TRACCAR_SYNC_ENABLED && env.TRACCAR_MODE !== 'simulator') {
    ctx.traccarSync.start(env.TRACCAR_SYNC_INTERVAL_MS);
  }

  server.listen(env.PORT, () => {
    console.log(`========================================================`);
    console.log(`  trackergpsX Backend corriendo en puerto ${env.PORT}`);
    console.log(`  API REST:     http://localhost:${env.PORT}/api/v1`);
    console.log(`  OsmAnd Direct: http://localhost:${env.PORT}/osmand`);
    console.log(`  Swagger UI:   http://localhost:${env.PORT}/docs`);
    console.log(`  WebSocket:    ws://localhost:${env.PORT}/ws?token=<JWT>`);
    console.log(`  GT06 Directo: ${ctx.gt06Server.isListening() ? `tcp://0.0.0.0:${ctx.gt06Server.getPort()}` : 'desactivado / ocupado'}`);
    console.log(`  Modo GPS:     ${env.TRACCAR_MODE}`);
    console.log(`  Base datos:   ${ctx.db.getEngine().toUpperCase()}`);
    console.log(`========================================================`);
  });

  const shutdown = () => {
    console.log('Deteniendo trackergpsX Backend...');
    ctx.simulator.stop();
    ctx.traccarSync.stop();
    void ctx.gt06Server.stop();
    ctx.lockScheduler.stop();
    ctx.billingScheduler.stop();
    ctx.complianceScheduler.stop();
    ctx.wsHub.close();
    server.close(() => {
      void ctx.db.close().finally(() => process.exit(0));
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Error fatal al iniciar el servidor:', err);
  process.exit(1);
});
