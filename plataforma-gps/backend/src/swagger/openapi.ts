/**
 * Especificación OpenAPI 3.0.3 (Swagger) completa de trackergpsX API.
 * Diseñada para consumo desde Web (React) y futura aplicación Android (Kotlin/Retrofit).
 */
export function buildOpenApiSpec(serverUrl = 'http://localhost:4000') {
  return {
    openapi: '3.0.3',
    info: {
      title: 'trackergpsX — API REST',
      version: '1.0.0',
      description:
        'API REST y WebSocket para plataforma de rastreo GPS con roles **Administrador** y **Cliente**. ' +
        'Incluye gestión de dispositivos, ubicación en vivo (OpenStreetMap/Nominatim), bloqueo y desbloqueo de motor, ' +
        '**bloqueo programado por hora con seguridad vial**, alarmas, notificaciones, exportación de rutas (GPX, KML, CSV, GeoJSON) ' +
        'y endpoints `/api/v1/test/*` para pruebas sin hardware físico.\n\n' +
        '**WebSocket en tiempo real:** `ws://localhost:4000/ws?token=<accessToken>` ' +
        '(eventos: `connected`, `position_update`, `device_update`, `notification_new`).',
      contact: {
        name: 'Soporte trackergpsX',
      },
    },
    servers: [
      { url: serverUrl, description: 'Servidor actual' },
      { url: 'http://localhost:4000', description: 'Local desarrollo' },
    ],
    tags: [
      { name: 'Health', description: 'Estado de salud del servidor' },
      { name: 'Auth', description: 'Autenticación JWT y perfil propio' },
      { name: 'Admin', description: 'Administración global (solo rol admin)' },
      { name: 'Billing & Finanzas', description: 'Cobranza por dispositivo, medios de pago, recaudo mensual, gastos y corte por mora (Modo Profesional)' },
      { name: 'Documentos & Pico y Placa', description: 'SOAT, Tecnomecánica, Licencia, Póliza, Impuesto (alertas 30/15/7/1d) y Pico y Placa Colombia con festivos públicos' },
      { name: 'Webhooks & n8n', description: 'Webhooks salientes firmados (HMAC-SHA256) y receptor de pagos entrantes desde n8n / WhatsApp' },
      { name: 'Devices', description: 'Dispositivos GPS, ubicación y bloqueo remoto' },
      { name: 'Routes', description: 'Historial de rutas y descarga en GPX/KML/CSV/GeoJSON' },
      { name: 'Lock Schedules', description: 'Bloqueo y desbloqueo programado por horario' },
      { name: 'Alarms & Notifications', description: 'Reglas de alarma y bandeja de notificaciones' },
      { name: 'Webhooks', description: 'Recepción de posiciones y alarmas reales desde Traccar Server (VL03, WanWay, GL06)' },
      { name: 'Testing', description: 'Endpoints de simulación y pruebas unitarias/manuales' },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Obtén el token en POST /api/v1/auth/login o /api/v1/auth/register',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            error: { type: 'string', example: 'Acceso denegado.' },
          },
        },
        Company: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'Domicilios Rápidos S.A.S.' },
            taxId: { type: 'string', nullable: true, example: '901.234.567-8' },
            maxVehicles: { type: 'integer', example: 25 },
            contactEmail: { type: 'string', nullable: true },
            phone: { type: 'string', nullable: true },
            active: { type: 'boolean', example: true },
            vehicleCount: { type: 'integer', example: 2 },
            userCount: { type: 'integer', example: 1 },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        User: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 2 },
            companyId: { type: 'integer', nullable: true, example: 1 },
            companyName: { type: 'string', nullable: true, example: 'Domicilios Rápidos S.A.S.' },
            name: { type: 'string', example: 'Carlos Méndez' },
            email: { type: 'string', example: 'carlos@cliente.gps' },
            role: { type: 'string', enum: ['admin', 'client'] },
            phone: { type: 'string', nullable: true, example: '+57 310 555 1234' },
            timezone: { type: 'string', example: 'America/Bogota' },
            active: { type: 'boolean', example: true },
            avatarData: { type: 'string', nullable: true, description: 'Data URL comprimido (WebP/JPEG/PNG)' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        AuthResponse: {
          type: 'object',
          properties: {
            accessToken: { type: 'string' },
            refreshToken: { type: 'string' },
            user: { $ref: '#/components/schemas/User' },
          },
        },
        Geofence: {
          type: 'object',
          properties: {
            lat: { type: 'number', example: 4.6768 },
            lng: { type: 'number', example: -74.0545 },
            radiusMeters: { type: 'number', example: 5000 },
          },
        },
        Device: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            ownerId: { type: 'integer', example: 2 },
            ownerName: { type: 'string', example: 'Carlos Méndez' },
            companyId: { type: 'integer', nullable: true, example: 1 },
            companyName: { type: 'string', nullable: true, example: 'Domicilios Rápidos S.A.S.' },
            traccarDeviceId: { type: 'integer', nullable: true },
            uniqueId: { type: 'string', example: '356938035643809' },
            name: { type: 'string', example: 'Yamaha MT-03' },
            plate: { type: 'string', nullable: true, example: 'ABC-12F' },
            brand: { type: 'string', nullable: true, example: 'Yamaha' },
            model: { type: 'string', nullable: true, example: 'MT-03 2024' },
            vehicleType: { type: 'string', enum: ['moto', 'car', 'truck'] },
            iconKey: {
              type: 'string',
              enum: [
                'moto_urban',
                'moto_sport',
                'moto_touring',
                'moto_scooter',
                'moto_delivery',
                'moto_cross',
                'moto_cruiser',
                'car_sedan',
                'car_suv',
                'car_pickup',
                'van',
                'truck',
                'atv',
                'ebike',
              ],
            },
            iconColor: { type: 'string', nullable: true, example: '#10b981' },
            photoData: { type: 'string', nullable: true },
            planName: { type: 'string', nullable: true, example: 'Plan Pro Mensual' },
            expiresAt: { type: 'string', format: 'date-time', nullable: true },
            isExpired: { type: 'boolean', example: false },
            status: { type: 'string', enum: ['online', 'offline'] },
            engineLocked: { type: 'boolean', example: false },
            pendingLock: { type: 'boolean', example: false },
            speedLimitKmh: { type: 'number', example: 80 },
            geofence: { allOf: [{ $ref: '#/components/schemas/Geofence' }], nullable: true },
            lastPosition: {
              type: 'object',
              nullable: true,
              properties: {
                lat: { type: 'number', example: 4.711 },
                lng: { type: 'number', example: -74.0721 },
                speedKmh: { type: 'number', example: 35 },
                course: { type: 'number', example: 180 },
                battery: { type: 'number', example: 89 },
                ignition: { type: 'boolean', example: true },
                address: { type: 'string', nullable: true },
                recordedAt: { type: 'string', format: 'date-time', nullable: true },
              },
            },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        LockSchedule: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            deviceId: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'Bloqueo Nocturno' },
            lockTime: { type: 'string', example: '23:00' },
            unlockTime: { type: 'string', nullable: true, example: '05:30' },
            daysOfWeek: {
              type: 'array',
              items: { type: 'string', enum: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] },
            },
            timezone: { type: 'string', example: 'America/Bogota' },
            safeMaxSpeedKmh: { type: 'number', example: 10 },
            enabled: { type: 'boolean', example: true },
            lastLockRunDate: { type: 'string', nullable: true },
            lastUnlockRunDate: { type: 'string', nullable: true },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        AlarmRule: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            deviceId: { type: 'integer' },
            type: {
              type: 'string',
              enum: [
                'overspeed',
                'geofence_exit',
                'unauthorized_movement',
                'low_battery',
                'power_cut',
                'sos',
                'ignition_on',
              ],
            },
            enabled: { type: 'boolean' },
            thresholdValue: { type: 'number', nullable: true },
            notifyWeb: { type: 'boolean' },
            notifyPush: { type: 'boolean' },
          },
        },
        Notification: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            userId: { type: 'integer' },
            deviceId: { type: 'integer' },
            deviceName: { type: 'string' },
            type: { type: 'string' },
            severity: { type: 'string', enum: ['info', 'warning', 'critical'] },
            title: { type: 'string' },
            message: { type: 'string' },
            lat: { type: 'number', nullable: true },
            lng: { type: 'number', nullable: true },
            isRead: { type: 'boolean' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    paths: {
      '/api/v1/health': {
        get: {
          tags: ['Health'],
          summary: 'Estado del servidor y conexión Traccar',
          responses: { '200': { description: 'Servidor operativo' } },
        },
      },
      '/api/v1/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Iniciar sesión y obtener tokens JWT',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['email', 'password'],
                  properties: {
                    email: { type: 'string', example: 'carlos@cliente.gps' },
                    password: { type: 'string', example: 'Cliente1234!' },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Login exitoso',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } },
            },
            '401': { description: 'Credenciales incorrectas' },
          },
        },
      },
      '/api/v1/auth/register': {
        post: {
          tags: ['Auth'],
          summary: 'Registrar nueva cuenta cliente',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name', 'email', 'password'],
                  properties: {
                    name: { type: 'string', example: 'Pedro Ramírez' },
                    email: { type: 'string', example: 'pedro@cliente.gps' },
                    password: { type: 'string', example: 'Secreta123!' },
                    phone: { type: 'string', example: '+57 300 111 2233' },
                  },
                },
              },
            },
          },
          responses: {
            '201': {
              description: 'Cliente registrado',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } },
            },
            '409': { description: 'Correo ya registrado' },
          },
        },
      },
      '/api/v1/auth/refresh': {
        post: {
          tags: ['Auth'],
          summary: 'Renovar accessToken con refreshToken',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['refreshToken'],
                  properties: { refreshToken: { type: 'string' } },
                },
              },
            },
          },
          responses: { '200': { description: 'Tokens renovados' }, '401': { description: 'Refresh token inválido' } },
        },
      },
      '/api/v1/auth/me': {
        get: {
          tags: ['Auth'],
          summary: 'Ver perfil propio',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Perfil actual', content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } } },
        },
        put: {
          tags: ['Auth'],
          summary: 'Editar perfil propio o cambiar contraseña',
          security: [{ BearerAuth: [] }],
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    phone: { type: 'string' },
                    timezone: { type: 'string', example: 'America/Bogota' },
                    currentPassword: { type: 'string' },
                    newPassword: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Perfil actualizado' } },
        },
      },
      '/api/v1/admin/dashboard': {
        get: {
          tags: ['Admin'],
          summary: 'KPIs globales de toda la plataforma (solo admin)',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Estadísticas globales' }, '403': { description: 'Solo administrador' } },
        },
      },
      '/api/v1/admin/users': {
        get: {
          tags: ['Admin'],
          summary: 'Listar todos los clientes y administradores',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Lista de usuarios' } },
        },
        post: {
          tags: ['Admin'],
          summary: 'Crear cliente o administrador',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name', 'email', 'password'],
                  properties: {
                    name: { type: 'string' },
                    email: { type: 'string' },
                    password: { type: 'string' },
                    role: { type: 'string', enum: ['admin', 'client'] },
                    phone: { type: 'string' },
                    timezone: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Usuario creado' } },
        },
      },
      '/api/v1/admin/users/{id}': {
        put: {
          tags: ['Admin'],
          summary: 'Editar cliente (nombre, rol, estado activo/inactivo, contraseña)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Usuario actualizado' } },
        },
        delete: {
          tags: ['Admin'],
          summary: 'Eliminar cliente',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '204': { description: 'Eliminado' } },
        },
      },
      '/api/v1/admin/companies': {
        get: {
          tags: ['Admin'],
          summary: 'Listar todas las empresas con conteo de vehículos y dueños',
          security: [{ BearerAuth: [] }],
          responses: {
            '200': {
              description: 'Lista de empresas',
              content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Company' } } } },
            },
          },
        },
        post: {
          tags: ['Admin'],
          summary: 'Crear empresa con cupo máximo de vehículos',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name'],
                  properties: {
                    name: { type: 'string', example: 'Envíos Express Ltda' },
                    taxId: { type: 'string', example: '901.555.444-1' },
                    maxVehicles: { type: 'integer', example: 20 },
                    contactEmail: { type: 'string', example: 'contacto@envios.co' },
                    phone: { type: 'string', example: '+57 300 123 4567' },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Empresa creada' } },
        },
      },
      '/api/v1/admin/companies/{id}': {
        put: {
          tags: ['Admin'],
          summary: 'Editar empresa o cambiar su cupo máximo de vehículos',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Empresa actualizada' } },
        },
        delete: {
          tags: ['Admin'],
          summary: 'Eliminar empresa',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '204': { description: 'Eliminada' } },
        },
      },
      '/api/v1/admin/devices/{deviceId}/assign': {
        post: {
          tags: ['Admin'],
          summary: 'Asignar o reasignar un dispositivo GPS a un cliente y/o empresa (valida cupo)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'deviceId', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['ownerId'],
                  properties: {
                    ownerId: { type: 'integer', example: 2 },
                    companyId: { type: 'integer', nullable: true, example: 1 },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Dispositivo reasignado' },
            '409': { description: 'La empresa alcanzó su límite máximo de vehículos' },
          },
        },
      },
      '/api/v1/admin/devices/{id}/subscription': {
        put: {
          tags: ['Admin'],
          summary: 'Actualizar plan y fecha de vencimiento de suscripción de un vehículo',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    planName: { type: 'string', nullable: true, example: 'Plan Pro Anual' },
                    expiresAt: { type: 'string', format: 'date-time', nullable: true },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Suscripción actualizada' } },
        },
      },
      '/api/v1/admin/audit-logs': {
        get: {
          tags: ['Admin'],
          summary: 'Listar registros de auditoría de acciones sensibles (solo admin)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', default: 50 } }],
          responses: { '200': { description: 'Lista de eventos de auditoría' } },
        },
      },
      '/api/v1/devices': {
        get: {
          tags: ['Devices'],
          summary: 'Listar dispositivos (Admin: todos | Cliente: solo los suyos)',
          security: [{ BearerAuth: [] }],
          responses: {
            '200': {
              description: 'Lista de dispositivos',
              content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Device' } } } },
            },
          },
        },
        post: {
          tags: ['Devices'],
          summary: 'Crear dispositivo GPS / moto',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['uniqueId', 'name'],
                  properties: {
                    ownerId: { type: 'integer', description: 'Solo usado por admin' },
                    traccarDeviceId: { type: 'integer', nullable: true },
                    uniqueId: { type: 'string', example: '861234567890123' },
                    name: { type: 'string', example: 'Kawasaki Z400' },
                    plate: { type: 'string', example: 'QWE-99A' },
                    brand: { type: 'string', example: 'Kawasaki' },
                    model: { type: 'string', example: 'Z400 2025' },
                    vehicleType: { type: 'string', enum: ['moto', 'car', 'truck'] },
                    speedLimitKmh: { type: 'number', example: 80 },
                    initialLat: { type: 'number', example: 4.65 },
                    initialLng: { type: 'number', example: -74.08 },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Dispositivo creado' } },
        },
      },
      '/api/v1/devices/{id}': {
        get: {
          tags: ['Devices'],
          summary: 'Obtener detalle de un dispositivo',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Detalle del dispositivo' }, '403': { description: 'Pertenece a otro cliente' } },
        },
        put: {
          tags: ['Devices'],
          summary: 'Editar nombre, placa, marca, modelo, límite de velocidad o geocerca',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    plate: { type: 'string' },
                    brand: { type: 'string' },
                    model: { type: 'string' },
                    speedLimitKmh: { type: 'number' },
                    geofence: { allOf: [{ $ref: '#/components/schemas/Geofence' }], nullable: true },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Dispositivo actualizado' } },
        },
        delete: {
          tags: ['Devices'],
          summary: 'Eliminar dispositivo',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '204': { description: 'Eliminado' } },
        },
      },
      '/api/v1/devices/{id}/location': {
        get: {
          tags: ['Devices'],
          summary: 'Ubicación actual + dirección postal (Nominatim OSM libre)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Última ubicación y telemetría' } },
        },
      },
      '/api/v1/devices/{id}/lock': {
        post: {
          tags: ['Devices'],
          summary: 'Bloquear motor (engineStop) con validación de velocidad segura',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    forceImmediate: { type: 'boolean', example: false },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Motor bloqueado inmediatamente' },
            '202': { description: 'Bloqueo en espera de seguridad (velocidad > 20 km/h)' },
          },
        },
      },
      '/api/v1/devices/{id}/unlock': {
        post: {
          tags: ['Devices'],
          summary: 'Desbloquear motor (engineResume)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Motor desbloqueado' } },
        },
      },
      '/api/v1/devices/{id}/ignition': {
        post: {
          tags: ['Devices'],
          summary: 'Encender o apagar moto remotamente (con protección de velocidad segura)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['action'],
                  properties: {
                    action: { type: 'string', enum: ['start', 'stop'], example: 'start' },
                    forceImmediate: { type: 'boolean', example: false },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Encendido/apagado ejecutado' },
            '202': { description: 'Apagado puesto en espera de seguridad (velocidad > 20 km/h)' },
          },
        },
      },
      '/api/v1/devices/{id}/commands': {
        get: {
          tags: ['Devices'],
          summary: 'Historial de comandos enviados al dispositivo',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Bitácora de comandos' } },
        },
        post: {
          tags: ['Devices'],
          summary: 'Enviar comando personalizado al dispositivo',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['engineStop', 'engineResume', 'custom'] },
                    data: { type: 'string', example: 'STATUS#' },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Comando registrado' } },
        },
      },
      '/api/v1/devices/{id}/route': {
        get: {
          tags: ['Routes'],
          summary: 'Consultar ruta histórica y estadísticas (distancia, vel máx/media, duración)',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
            { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
          ],
          responses: { '200': { description: 'Puntos y resumen de ruta' } },
        },
      },
      '/api/v1/devices/{id}/route/export': {
        get: {
          tags: ['Routes'],
          summary: 'Descargar ruta histórica en GPX, KML, CSV o GeoJSON',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'format', in: 'query', required: true, schema: { type: 'string', enum: ['gpx', 'kml', 'csv', 'geojson'] } },
            { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
            { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
          ],
          responses: { '200': { description: 'Archivo descargable adjunto' } },
        },
      },
      '/api/v1/devices/{id}/lock-schedules': {
        get: {
          tags: ['Lock Schedules'],
          summary: 'Listar horarios de bloqueo programado del dispositivo',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Lista de horarios' } },
        },
        post: {
          tags: ['Lock Schedules'],
          summary: 'Crear horario de bloqueo/desbloqueo automático por hora',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name', 'lockTime', 'daysOfWeek'],
                  properties: {
                    name: { type: 'string', example: 'Bloqueo Nocturno' },
                    lockTime: { type: 'string', example: '23:00' },
                    unlockTime: { type: 'string', nullable: true, example: '05:30' },
                    daysOfWeek: {
                      type: 'array',
                      items: { type: 'string', enum: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] },
                      example: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
                    },
                    timezone: { type: 'string', example: 'America/Bogota' },
                    safeMaxSpeedKmh: { type: 'number', example: 10 },
                    enabled: { type: 'boolean', example: true },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Horario creado' } },
        },
      },
      '/api/v1/devices/{id}/lock-schedules/{scheduleId}': {
        put: {
          tags: ['Lock Schedules'],
          summary: 'Editar horario de bloqueo programado',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'scheduleId', in: 'path', required: true, schema: { type: 'integer' } },
          ],
          responses: { '200': { description: 'Actualizado' } },
        },
        delete: {
          tags: ['Lock Schedules'],
          summary: 'Eliminar horario de bloqueo programado',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'scheduleId', in: 'path', required: true, schema: { type: 'integer' } },
          ],
          responses: { '204': { description: 'Eliminado' } },
        },
      },
      '/api/v1/devices/{id}/alarms': {
        get: {
          tags: ['Alarms & Notifications'],
          summary: 'Listar reglas de alarma de un dispositivo',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Reglas de alarma' } },
        },
        post: {
          tags: ['Alarms & Notifications'],
          summary: 'Crear regla de alarma en un dispositivo',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '201': { description: 'Alarma creada' } },
        },
      },
      '/api/v1/devices/{id}/alarms/{alarmId}': {
        put: {
          tags: ['Alarms & Notifications'],
          summary: 'Activar/desactivar o cambiar umbral de una alarma',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'alarmId', in: 'path', required: true, schema: { type: 'integer' } },
          ],
          responses: { '200': { description: 'Alarma actualizada' } },
        },
        delete: {
          tags: ['Alarms & Notifications'],
          summary: 'Eliminar regla de alarma',
          security: [{ BearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
            { name: 'alarmId', in: 'path', required: true, schema: { type: 'integer' } },
          ],
          responses: { '204': { description: 'Alarma eliminada' } },
        },
      },
      '/api/v1/notifications': {
        get: {
          tags: ['Alarms & Notifications'],
          summary: 'Listar notificaciones (Admin: todas | Cliente: solo las suyas)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'unread', in: 'query', schema: { type: 'boolean' } }],
          responses: { '200': { description: 'Lista de notificaciones' } },
        },
      },
      '/api/v1/notifications/{id}/read': {
        patch: {
          tags: ['Alarms & Notifications'],
          summary: 'Marcar notificación como leída',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Notificación marcada como leída' } },
        },
      },
      '/api/v1/notifications/read-all': {
        post: {
          tags: ['Alarms & Notifications'],
          summary: 'Marcar todas las notificaciones como leídas',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'OK' } },
        },
      },
      '/api/v1/notifications/{id}': {
        delete: {
          tags: ['Alarms & Notifications'],
          summary: 'Eliminar notificación',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '204': { description: 'Eliminada' } },
        },
      },
      '/api/v1/test/simulate-position': {
        post: {
          tags: ['Testing'],
          summary: 'Inyectar posición GPS simulada (evalúa alarmas, geocercas y bloqueo diferido)',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['deviceId', 'lat', 'lng', 'speedKmh'],
                  properties: {
                    deviceId: { type: 'integer', example: 1 },
                    lat: { type: 'number', example: 4.715 },
                    lng: { type: 'number', example: -74.075 },
                    speedKmh: { type: 'number', example: 95 },
                    battery: { type: 'number', example: 80 },
                    ignition: { type: 'boolean', example: true },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Posición procesada' } },
        },
      },
      '/api/v1/test/trigger-alarm': {
        post: {
          tags: ['Testing'],
          summary: 'Disparar alarma manualmente (SOS, corte energía, velocidad, etc.)',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['deviceId', 'type'],
                  properties: {
                    deviceId: { type: 'integer', example: 1 },
                    type: {
                      type: 'string',
                      enum: ['sos', 'power_cut', 'overspeed', 'geofence_exit', 'unauthorized_movement', 'low_battery', 'ignition_on'],
                    },
                    message: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Alarma creada y enviada por WebSocket' } },
        },
      },
      '/api/v1/test/run-scheduler': {
        post: {
          tags: ['Testing'],
          summary: 'Ejecutar el scheduler de bloqueo programado simulando cualquier fecha/hora ISO',
          security: [{ BearerAuth: [] }],
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    simulatedIsoDate: {
                      type: 'string',
                      example: '2026-12-21T04:00:00.000Z',
                      description: '04:00 UTC equivale a las 23:00 en America/Bogota (UTC-5)',
                    },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Resultado de la evaluación de horarios' } },
        },
      },
      '/api/v1/test/simulator': {
        get: {
          tags: ['Testing'],
          summary: 'Consultar si el simulador de movimiento automático está encendido',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Estado del simulador' } },
        },
        post: {
          tags: ['Testing'],
          summary: 'Encender o apagar el simulador automático de movimiento GPS',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['enabled'],
                  properties: { enabled: { type: 'boolean', example: true } },
                },
              },
            },
          },
          responses: { '200': { description: 'Estado actualizado' } },
        },
      },
      '/api/v1/alarms': {
        get: {
          tags: ['Alarms & Notifications'],
          summary: 'Listar todas las reglas de alerta del usuario (admin: toda la flota)',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Listado global de alertas con nombre personalizado y dispositivo' } },
        },
      },
      '/api/v1/alarms/bulk': {
        post: {
          tags: ['Alarms & Notifications'],
          summary: 'Crear una alerta con nombre personalizado sobre uno o varios dispositivos',
          security: [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['deviceIds', 'name', 'type'],
                  properties: {
                    deviceIds: { type: 'array', items: { type: 'integer' }, example: [1, 2] },
                    name: { type: 'string', example: 'Entrada a Cartagena' },
                    type: {
                      type: 'string',
                      enum: [
                        'overspeed', 'geofence_exit', 'geofence_enter', 'unauthorized_movement',
                        'low_battery', 'power_cut', 'sos', 'ignition_on', 'ignition_off',
                        'movement_start', 'idle_time', 'offline',
                      ],
                    },
                    thresholdValue: { type: 'number', nullable: true, example: 80 },
                    enabled: { type: 'boolean', example: true },
                  },
                },
              },
            },
          },
          responses: {
            '201': { description: 'Alertas creadas correctamente' },
            '403': { description: 'Intento de crear alerta en un dispositivo ajeno' },
          },
        },
      },
      '/api/v1/osmand': {
        get: {
          tags: ['Webhooks'],
          summary: 'Receptor directo OsmAnd (Traccar Client clásico por query string)',
          description:
            'Recibe ubicaciones directamente desde la app Traccar Client sin necesidad del Traccar antiguo (`:8082`). También disponible en `/osmand`. Convierte velocidad de nudos a km/h.',
          responses: {
            '200': { description: 'Ubicación registrada en trackergpsX' },
            '400': { description: 'Falta parámetro `id` o dispositivo no registrado' },
          },
        },
        post: {
          tags: ['Webhooks'],
          summary: 'Receptor directo OsmAnd (Traccar Client v9+ JSON o form-urlencoded)',
          description:
            'Acepta el JSON moderno de Traccar Client (`{ device_id, location: { coords, battery, is_moving, alarm } }`) y también `application/x-www-form-urlencoded`. Disponible en `/osmand` y `/api/v1/osmand`.',
          responses: {
            '200': { description: 'Ubicación/alarma registrada en trackergpsX' },
            '400': { description: 'Falta `device_id` o `id`' },
            '404': { description: 'Dispositivo no registrado en trackergpsX' },
          },
        },
      },
      '/api/v1/webhooks/traccar': {
        post: {
          tags: ['Webhooks'],
          summary: 'Recibir posiciones y alarmas en tiempo real desde Traccar Server',
          description:
            'Acepta el formato oficial `forward.json` de Traccar (`{ position, device, event }`) convirtiendo velocidad de nudos a km/h, o un JSON plano por `uniqueId` (IMEI). Auto-vincula `traccarDeviceId` si coincide el IMEI. Si `TRACCAR_WEBHOOK_SECRET` está definido, exige `X-Webhook-Secret`, `Authorization: Bearer <secret>` o `?secret=<secret>`.',
          responses: {
            '200': { description: 'Posición/alarma procesada correctamente' },
            '202': { description: 'Dispositivo ignorado (IMEI no registrado en trackergpsX)' },
            '400': { description: 'Payload inválido' },
            '401': { description: 'Webhook secret inválido o ausente' },
          },
        },
      },
      '/api/v1/admin/traccar/sync': {
        post: {
          tags: ['Admin'],
          summary: 'Sincronizar manualmente dispositivos y últimas posiciones desde Traccar real (por IMEI)',
          security: [{ BearerAuth: [] }],
          responses: {
            '200': { description: 'Resumen de equipos revisados, auto-vinculados y posiciones ingeridas' },
            '403': { description: 'Solo administrador' },
          },
        },
      },
      '/api/v1/billing/my-status': {
        get: {
          tags: ['Billing & Finanzas'],
          summary: 'Estado de pago del usuario autenticado (paywall, deudas y medios de pago activos)',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Estado de cobranza y medios de pago habilitados' } },
        },
      },
      '/api/v1/billing/admin/summary': {
        get: {
          tags: ['Billing & Finanzas'],
          summary: 'Resumen financiero mensual (recaudo, gastos, utilidad neta, MRR y gráfico 6 meses)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'month', in: 'query', schema: { type: 'string', example: '2027-01' } }],
          responses: { '200': { description: 'KPIs financieros mensuales' }, '403': { description: 'Solo admin' } },
        },
      },
      '/api/v1/billing/admin/devices': {
        get: {
          tags: ['Billing & Finanzas'],
          summary: 'Listado de cobranza por dispositivo con política de corte y datos del dueño',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Dispositivos con estado de cobranza' } },
        },
      },
      '/api/v1/billing/admin/devices/{id}': {
        put: {
          tags: ['Billing & Finanzas'],
          summary: 'Actualizar tarifa, estado de pago y política (warn_only, hide_tracking, lock_and_hide)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Configuración de cobranza actualizada' } },
        },
      },
      '/api/v1/billing/admin/devices/{id}/remind': {
        post: {
          tags: ['Billing & Finanzas'],
          summary: 'Enviar aviso de pago al cliente y disparar webhook billing.reminder hacia n8n',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Recordatorio enviado y webhooks disparados' } },
        },
      },
      '/api/v1/billing/admin/payment-methods': {
        get: { tags: ['Billing & Finanzas'], summary: 'Listar medios de pago', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Lista de medios de pago' } } },
        post: { tags: ['Billing & Finanzas'], summary: 'Crear medio de pago (Nequi, Daviplata, Bancolombia, PSE, etc.)', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Medio de pago creado' } } },
      },
      '/api/v1/billing/admin/payment-methods/{id}': {
        put: { tags: ['Billing & Finanzas'], summary: 'Editar medio de pago', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { '200': { description: 'Actualizado' } } },
        delete: { tags: ['Billing & Finanzas'], summary: 'Eliminar medio de pago', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { '204': { description: 'Eliminado' } } },
      },
      '/api/v1/billing/admin/payments': {
        get: { tags: ['Billing & Finanzas'], summary: 'Listar pagos recibidos (filtrable por ?month=YYYY-MM)', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Pagos del mes' } } },
        post: { tags: ['Billing & Finanzas'], summary: 'Registrar pago, extender vencimiento, desbloquear motor y disparar payment.received', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Pago registrado' } } },
      },
      '/api/v1/billing/admin/payments/{id}': {
        delete: { tags: ['Billing & Finanzas'], summary: 'Eliminar registro de pago', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { '204': { description: 'Eliminado' } } },
      },
      '/api/v1/billing/admin/expenses': {
        get: { tags: ['Billing & Finanzas'], summary: 'Listar gastos operativos (?month=YYYY-MM)', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Gastos del mes' } } },
        post: { tags: ['Billing & Finanzas'], summary: 'Registrar gasto operativo (SIMs, VPS, GPS, etc.)', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Gasto creado' } } },
      },
      '/api/v1/billing/admin/expenses/{id}': {
        put: { tags: ['Billing & Finanzas'], summary: 'Editar gasto operativo', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { '200': { description: 'Actualizado' } } },
        delete: { tags: ['Billing & Finanzas'], summary: 'Eliminar gasto operativo', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { '204': { description: 'Eliminado' } } },
      },
      '/api/v1/billing/admin/run-check': {
        post: {
          tags: ['Billing & Finanzas'],
          summary: 'Ejecutar manualmente la revisión de vencimientos, cortes por mora y recordatorios',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Resumen de acciones ejecutadas' } },
        },
      },
      '/api/v1/billing/admin/webhooks': {
        get: { tags: ['Webhooks & n8n'], summary: 'Listar suscripciones webhook salientes', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Lista de webhooks' } } },
        post: { tags: ['Webhooks & n8n'], summary: 'Crear webhook saliente hacia n8n (con firma HMAC-SHA256)', security: [{ BearerAuth: [] }], responses: { '201': { description: 'Webhook creado' } } },
      },
      '/api/v1/billing/admin/webhooks/{id}': {
        put: { tags: ['Webhooks & n8n'], summary: 'Editar webhook saliente', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { '200': { description: 'Actualizado' } } },
        delete: { tags: ['Webhooks & n8n'], summary: 'Eliminar webhook saliente', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { '204': { description: 'Eliminado' } } },
      },
      '/api/v1/billing/admin/webhooks/{id}/test': {
        post: { tags: ['Webhooks & n8n'], summary: 'Enviar evento webhook.test y registrar respuesta HTTP', security: [{ BearerAuth: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { '200': { description: 'Resultado de la entrega' } } },
      },
      '/api/v1/billing/admin/webhooks/deliveries': {
        get: { tags: ['Webhooks & n8n'], summary: 'Historial de entregas webhook (HTTP status, latencia y error)', security: [{ BearerAuth: [] }], responses: { '200': { description: 'Últimas entregas' } } },
      },
      '/api/v1/webhooks/n8n/payment': {
        post: {
          tags: ['Webhooks & n8n'],
          summary: 'Confirmar pago automáticamente desde n8n / WhatsApp / PSE',
          description:
            'Exige `X-Webhook-Secret` o `?secret=` igual a `N8N_WEBHOOK_SECRET` (o `TRACCAR_WEBHOOK_SECRET`). Busca el vehículo por `deviceId`, `uniqueId` o `plate`, registra el pago, extiende `expiresAt` y desbloquea el motor si estaba cortado.',
          responses: {
            '201': { description: 'Pago registrado y dispositivo reactivado' },
            '401': { description: 'Secreto inválido' },
            '404': { description: 'Vehículo no encontrado' },
            '503': { description: 'Secreto no configurado en el servidor' },
          },
        },
      },
      '/api/v1/compliance/documents': {
        get: {
          tags: ['Documentos & Pico y Placa'],
          summary: 'Listar documentos legales (SOAT, Tecnomecánica, Licencia, Póliza, Impuesto)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'deviceId', in: 'query', schema: { type: 'integer' } }],
          responses: { '200': { description: 'Documentos con daysLeft y estado' } },
        },
        post: {
          tags: ['Documentos & Pico y Placa'],
          summary: 'Registrar documento legal con fecha de vencimiento y foto opcional comprimida',
          security: [{ BearerAuth: [] }],
          responses: { '201': { description: 'Documento creado' } },
        },
      },
      '/api/v1/compliance/documents/{id}': {
        put: {
          tags: ['Documentos & Pico y Placa'],
          summary: 'Editar documento (reinicia hitos de alerta si cambia expiresAt)',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Actualizado' } },
        },
        delete: {
          tags: ['Documentos & Pico y Placa'],
          summary: 'Eliminar documento legal',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '204': { description: 'Eliminado' } },
        },
      },
      '/api/v1/compliance/pico-placa': {
        get: {
          tags: ['Documentos & Pico y Placa'],
          summary: 'Evaluar Pico y Placa (hoy y mañana) usando festivos de Colombia (API-Colombia / Nager.Date)',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Estado diario por vehículo y catálogo de ciudades' } },
        },
      },
      '/api/v1/compliance/pico-placa/{deviceId}': {
        put: {
          tags: ['Documentos & Pico y Placa'],
          summary: 'Configurar ciudad, horario, días personalizados y exención de Pico y Placa',
          security: [{ BearerAuth: [] }],
          parameters: [{ name: 'deviceId', in: 'path', required: true, schema: { type: 'integer' } }],
          responses: { '200': { description: 'Configuración guardada y evaluación actualizada' } },
        },
      },
      '/api/v1/compliance/check': {
        post: {
          tags: ['Documentos & Pico y Placa'],
          summary: 'Ejecutar manualmente alertas de documentos (30/15/7/1d) y Pico y Placa',
          security: [{ BearerAuth: [] }],
          responses: { '200': { description: 'Resumen de alertas enviadas' } },
        },
      },
    },
  };
}
