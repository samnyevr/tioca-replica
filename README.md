# TIOCA — Travel Issuance & Overseas Citizen Assistance Platform

A cloud-native microservices platform for travel registration, document tracking, personalized alerts, and overseas assistance. Built with Domain-Driven Design, Event-Driven Architecture, and AWS-native services.

---

## Repository Structure

```
tioca-replica/
├── shared/
│   ├── events/
│   │   ├── eventTypes.js          # Event name constants
│   │   └── eventPublisher.js      # EventBridge publisher utility
│   ├── middleware/
│   │   ├── authMiddleware.js      # JWT verification middleware
│   │   └── validateInput.js       # Joi schema validation middleware factory
│   └── utils/
│       ├── logger.js              # Structured JSON logger
│       ├── response.js            # HTTP response helpers
│       └── dynamoClient.js        # DynamoDB DocumentClient factory
│
├── services/
│   ├── auth-service/              # Authentication via AWS Cognito
│   ├── profile-service/           # Citizen profile management
│   ├── travel-service/            # Trip lifecycle management
│   ├── alert-service/             # Alerts + EventBridge consumers
│   ├── document-service/          # Passport/visa tracking
│   └── assistance-service/        # Emergency assistance requests
│
├── README.md                      # This file — functions & connections
└── README-AWS.md                  # AWS service mapping
```

Each service follows this internal structure:

```
<service>/
├── src/
│   ├── handlers/                  # Request handlers (thin layer)
│   │   └── consumers/             # (alert-service) EventBridge consumers
│   ├── models/                    # Domain models + Joi validation
│   ├── services/                  # Business logic layer
│   ├── routes/                    # Express router definitions
│   ├── app.js                     # Express app setup
│   └── lambda.js                  # Lambda entry point (serverless-http)
└── package.json
```

---

## Shared Layer

### `shared/utils/logger.js`

Structured JSON logger. All services import this to emit consistent logs.

| Function | Description |
|---|---|
| `logger.info(message, meta)` | Logs informational events as `{ level: "info", message, timestamp, ...meta }` |
| `logger.warn(message, meta)` | Logs warnings |
| `logger.error(message, meta)` | Logs errors, accepts an `err` field with stack trace |

All output goes to `stdout` → captured by CloudWatch Logs automatically in Lambda.

---

### `shared/utils/response.js`

Consistent HTTP response format for all handlers.

| Function | Description |
|---|---|
| `success(res, data, statusCode)` | Sends `{ success: true, data }` with status 200 (or custom) |
| `error(res, message, statusCode)` | Sends `{ success: false, message }` with status 400 (or custom) |
| `notFound(res, message)` | Sends 404 response |
| `serverError(res, err)` | Logs error and sends 500 with generic message |

---

### `shared/utils/dynamoClient.js`

Creates a singleton DynamoDB `DocumentClient` from AWS SDK v3. Reads `process.env.AWS_REGION` (default: `us-east-1`).

All service-layer files import this to run DynamoDB commands without re-initializing the client.

---

### `shared/events/eventTypes.js`

String constants for all platform events:

| Constant | Value | Description |
|---|---|---|
| `TRIP_CREATED` | `"TRIP_CREATED"` | New trip registered |
| `PASSPORT_EXPIRING` | `"PASSPORT_EXPIRING"` | Passport within 90 days of expiry |
| `ASSISTANCE_REQUESTED` | `"ASSISTANCE_REQUESTED"` | Emergency request submitted |
| `ALERT_GENERATED` | `"ALERT_GENERATED"` | Alert created for a user |

---

### `shared/events/eventPublisher.js`

Publishes events to AWS EventBridge.

| Function | Description |
|---|---|
| `publishEvent(eventType, detail)` | Puts an event onto the bus `process.env.EVENT_BUS_NAME` with source `tioca.platform` and detail-type equal to `eventType` |

Used by: travel-service, document-service, assistance-service, alert-service.

---

### `shared/middleware/authMiddleware.js`

Express middleware that protects routes.

**Flow:** Reads `Authorization: Bearer <token>` → verifies JWT using `process.env.JWT_SECRET` → attaches decoded payload to `req.user` → calls `next()`. Returns `401` if token is missing or invalid.

All protected routes in every service use this middleware.

---

### `shared/middleware/validateInput.js`

Factory function that returns an Express middleware.

**Usage:** `validateInput(joiSchema)` → middleware that validates `req.body` against the schema. Returns `400` with all validation error messages if invalid, otherwise calls `next()`.

---

## Service: Auth Service

**Port:** 3001
**Purpose:** User registration, login, and email verification via AWS Cognito.

### Routes

| Method | Path | Handler | Description |
|---|---|---|---|
| POST | `/auth/register` | `register.js` | Creates new Cognito user |
| POST | `/auth/login` | `login.js` | Authenticates user, returns tokens |
| POST | `/auth/verify` | `verify.js` | Confirms registration with email code |

### Handlers

#### `handlers/register.js`
- Accepts `{ email, password, name }` from `req.body`
- Calls `SignUpCommand` via Cognito with `COGNITO_USER_POOL_CLIENT_ID`
- Returns Cognito `UserSub` on success

#### `handlers/login.js`
- Accepts `{ email, password }`
- Calls `InitiateAuthCommand` with `USER_PASSWORD_AUTH` flow
- Returns `{ AccessToken, IdToken, RefreshToken }` from Cognito

#### `handlers/verify.js`
- Accepts `{ email, code }`
- Calls `ConfirmSignUpCommand` to activate the user account

### Connections
- Calls **AWS Cognito** for all operations
- No DynamoDB usage
- No events published
- Other services verify JWTs independently using `JWT_SECRET`

---

## Service: Profile Service

**Port:** 3002
**Purpose:** Manage citizen personal data. Owns the `PROFILES_TABLE` DynamoDB table.

### Routes (all protected by authMiddleware)

| Method | Path | Handler | Description |
|---|---|---|---|
| POST | `/profiles` | `createProfile.js` | Create profile for authenticated user |
| GET | `/profiles/:userId` | `getProfile.js` | Retrieve profile by userId |
| PUT | `/profiles/:userId` | `updateProfile.js` | Update profile fields |

### Handlers

#### `handlers/createProfile.js`
- Gets `userId` from `req.user.sub` (JWT)
- Passes `req.body` + `userId` to `profileService.createProfile()`

#### `handlers/getProfile.js`
- Calls `profileService.getProfile(req.params.userId)`
- Returns 404 if not found

#### `handlers/updateProfile.js`
- Calls `profileService.updateProfile(req.params.userId, req.body)`
- Builds DynamoDB `UpdateExpression` dynamically

### Service Layer: `services/profileService.js`

| Method | DynamoDB Operation | Description |
|---|---|---|
| `createProfile(data)` | `PutCommand` | Writes new profile item |
| `getProfile(userId)` | `GetCommand` | Reads profile by PK |
| `updateProfile(userId, updates)` | `UpdateCommand` | Updates specified fields + `updatedAt` |
| `deleteProfile(userId)` | `DeleteCommand` | Removes profile item |

### Model: `models/Profile.js`

Fields: `userId`, `email`, `name`, `phoneNumber`, `nationality`, `dateOfBirth`, `createdAt`, `updatedAt`

`Profile.validate(data)` — Joi schema, requires `email` and `name`.

### Connections
- Reads/writes **DynamoDB** `PROFILES_TABLE`
- Uses `authMiddleware` (verifies JWT)
- No events published or consumed

---

## Service: Travel Service

**Port:** 3003
**Purpose:** Manage trip lifecycle. Owns `TRIPS_TABLE`. **Publishes `TRIP_CREATED` event.**

### Routes (all protected by authMiddleware)

| Method | Path | Handler | Description |
|---|---|---|---|
| POST | `/trips` | `createTrip.js` | Register a new trip |
| GET | `/trips` | `listTrips.js` | List all trips for user |
| GET | `/trips/:id` | `getTrip.js` | Get single trip |
| PUT | `/trips/:id` | `updateTrip.js` | Update trip details |
| DELETE | `/trips/:id` | `deleteTrip.js` | Cancel trip (soft delete) |

### Handlers

#### `handlers/createTrip.js`
- Generates UUID for trip `id`
- Attaches `userId` from `req.user.sub`
- Calls `tripService.createTrip()` which saves to DynamoDB **and** publishes `TRIP_CREATED`

#### `handlers/listTrips.js`
- Calls `tripService.listTripsByUser(req.user.sub)`
- Queries DynamoDB using `userId-index` GSI

#### `handlers/getTrip.js`
- Calls `tripService.getTrip(req.params.id)`

#### `handlers/updateTrip.js`
- Calls `tripService.updateTrip(req.params.id, req.body)`

#### `handlers/deleteTrip.js`
- Calls `tripService.deleteTrip(req.params.id)` — sets `status = "cancelled"` (soft delete)

### Service Layer: `services/tripService.js`

| Method | DynamoDB Operation | Event Published |
|---|---|---|
| `createTrip(data)` | `PutCommand` | `TRIP_CREATED` |
| `getTrip(id)` | `GetCommand` | — |
| `listTripsByUser(userId)` | `QueryCommand` (GSI) | — |
| `updateTrip(id, updates)` | `UpdateCommand` | — |
| `deleteTrip(id)` | `UpdateCommand` (status=cancelled) | — |

### Model: `models/Trip.js`

Fields: `id`, `userId`, `destinationCountry`, `startDate`, `endDate`, `purpose`, `status` (planned/active/completed/cancelled), `createdAt`, `updatedAt`

### Connections
- Reads/writes **DynamoDB** `TRIPS_TABLE`
- **Publishes** `TRIP_CREATED` → EventBridge → consumed by Alert Service
- Uses `authMiddleware`

---

## Service: Alert Service

**Port:** 3004
**Purpose:** Generate and store user alerts. **Consumes** `TRIP_CREATED`, `PASSPORT_EXPIRING`, `ASSISTANCE_REQUESTED` events. **Publishes** `ALERT_GENERATED`.

### REST Routes (all protected by authMiddleware)

| Method | Path | Handler | Description |
|---|---|---|---|
| GET | `/alerts` | `getAlerts.js` | List alerts for user |
| PATCH | `/alerts/:id/read` | `markRead.js` | Mark alert as read |

### REST Handlers

#### `handlers/getAlerts.js`
- Calls `alertService.getAlertsByUser(req.user.sub)`
- Queries `ALERTS_TABLE` via `userId-index` GSI

#### `handlers/markRead.js`
- Calls `alertService.markAsRead(req.params.id)`
- Sets `read = true` on the alert item

### EventBridge Consumer Handlers

These are **raw Lambda handlers** (not Express) triggered by EventBridge rules.

#### `handlers/consumers/tripCreatedConsumer.js`
- **Trigger:** EventBridge rule matching `source: tioca.platform`, `detail-type: TRIP_CREATED`
- Parses `event.detail` for `{ userId, destinationCountry, startDate, endDate }`
- Calls `alertService.createAlert()` with type `"trip"`, message like "Trip to [country] registered for [date]"

#### `handlers/consumers/passportExpiringConsumer.js`
- **Trigger:** EventBridge rule matching `detail-type: PASSPORT_EXPIRING`
- Parses `event.detail` for `{ userId, passportNumber, expirationDate }`
- Creates alert with type `"passport"`, severity `"high"`

#### `handlers/consumers/assistanceRequestedConsumer.js`
- **Trigger:** EventBridge rule matching `detail-type: ASSISTANCE_REQUESTED`
- Parses `event.detail` for `{ userId, issueType, location }`
- Creates alert with type `"assistance"`, severity `"high"`

### Service Layer: `services/alertService.js`

| Method | DynamoDB Operation | Event Published |
|---|---|---|
| `createAlert(data)` | `PutCommand` | `ALERT_GENERATED` |
| `getAlertsByUser(userId)` | `QueryCommand` (GSI) | — |
| `markAsRead(id)` | `UpdateCommand` | — |

### Model: `models/Alert.js`

Fields: `id`, `userId`, `type`, `message`, `severity` (low/medium/high), `sourceEventType`, `relatedEntityId`, `read`, `createdAt`

### Connections
- Reads/writes **DynamoDB** `ALERTS_TABLE`
- **Consumes** events from **EventBridge** (3 consumer Lambda functions)
- **Publishes** `ALERT_GENERATED` event after every alert creation
- Uses `authMiddleware` for REST routes

---

## Service: Document Service

**Port:** 3005
**Purpose:** Track passports and visas. **Publishes `PASSPORT_EXPIRING`** on a schedule. Owns `PASSPORTS_TABLE`.

### Routes (all protected by authMiddleware)

| Method | Path | Handler | Description |
|---|---|---|---|
| POST | `/documents` | `createPassport.js` | Register a passport |
| GET | `/documents/:userId` | `getPassport.js` | Retrieve passport info |
| PUT | `/documents/:userId` | `updatePassport.js` | Update passport details |

### Handlers

#### `handlers/createPassport.js`
- Gets `userId` from `req.user.sub`
- Calls `documentService.createPassport()`
- Computes initial `status` based on expiration date (valid/expiring_soon/expired)

#### `handlers/getPassport.js`
- Calls `documentService.getPassport(req.params.userId)`

#### `handlers/updatePassport.js`
- Calls `documentService.updatePassport(req.params.userId, req.body)`

#### `handlers/checkExpiry.js` *(Scheduled Lambda)*
- **Not an Express route** — raw Lambda handler
- **Trigger:** CloudWatch/EventBridge Scheduler (e.g., daily cron)
- Calls `documentService.checkExpiringPassports()`
- Scans entire `PASSPORTS_TABLE` for passports expiring within 90 days
- Publishes `PASSPORT_EXPIRING` event for each one

### Service Layer: `services/documentService.js`

| Method | DynamoDB Operation | Event Published |
|---|---|---|
| `createPassport(data)` | `PutCommand` | — |
| `getPassport(userId)` | `GetCommand` | — |
| `updatePassport(userId, updates)` | `UpdateCommand` | — |
| `checkExpiringPassports()` | `ScanCommand` | `PASSPORT_EXPIRING` (per passport) |

### Model: `models/Passport.js`

Fields: `userId`, `passportNumber`, `issuingCountry`, `issueDate`, `expirationDate`, `status`, `createdAt`, `updatedAt`

### Connections
- Reads/writes **DynamoDB** `PASSPORTS_TABLE`
- **Publishes** `PASSPORT_EXPIRING` → EventBridge → consumed by Alert Service
- `checkExpiry.js` triggered by **CloudWatch Scheduler**

---

## Service: Assistance Service

**Port:** 3006
**Purpose:** Handle emergency assistance requests from overseas citizens. **Publishes `ASSISTANCE_REQUESTED`.** Owns `ASSISTANCE_TABLE`.

### Routes (all protected by authMiddleware)

| Method | Path | Handler | Description |
|---|---|---|---|
| POST | `/assistance` | `createRequest.js` | Submit an assistance request |
| GET | `/assistance` | `listRequests.js` | List user's requests |
| GET | `/assistance/:id` | `getRequest.js` | Get specific request |
| PATCH | `/assistance/:id/status` | `updateStatus.js` | Update request status (admin) |

### Handlers

#### `handlers/createRequest.js`
- Gets `userId` from `req.user.sub`
- Calls `assistanceService.createRequest()` which saves to DynamoDB and publishes event

#### `handlers/listRequests.js`
- Calls `assistanceService.listRequestsByUser(req.user.sub)`
- Queries via `userId-index` GSI

#### `handlers/getRequest.js`
- Calls `assistanceService.getRequest(req.params.id)`

#### `handlers/updateStatus.js`
- Calls `assistanceService.updateRequestStatus(req.params.id, status)` from `req.body`
- Transitions: open → in_progress → resolved → closed

### Service Layer: `services/assistanceService.js`

| Method | DynamoDB Operation | Event Published |
|---|---|---|
| `createRequest(data)` | `PutCommand` | `ASSISTANCE_REQUESTED` |
| `getRequest(id)` | `GetCommand` | — |
| `listRequestsByUser(userId)` | `QueryCommand` (GSI) | — |
| `updateRequestStatus(id, status)` | `UpdateCommand` | — |

### Model: `models/AssistanceRequest.js`

Fields: `id`, `userId`, `location`, `issueType` (medical/legal/lost_documents/evacuation/other), `description`, `status`, `createdAt`, `updatedAt`

### Connections
- Reads/writes **DynamoDB** `ASSISTANCE_TABLE`
- **Publishes** `ASSISTANCE_REQUESTED` → EventBridge → consumed by Alert Service
- Uses `authMiddleware`

---

## Event Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                        EVENT BUS (EventBridge)                   │
│                      source: tioca.platform                      │
└──────────────────────────────┬──────────────────────────────────┘
                               │
      ┌────────────────────────┼────────────────────────┐
      │                        │                        │
      ▼                        ▼                        ▼
  TRIP_CREATED          PASSPORT_EXPIRING       ASSISTANCE_REQUESTED
      │                        │                        │
  (travel-service         (document-service       (assistance-service
   tripService.            checkExpiry.js           createRequest)
   createTrip)             scheduled Lambda)
      │                        │                        │
      └────────────────────────┼────────────────────────┘
                               │
                               ▼
                    ┌──────────────────────┐
                    │     Alert Service    │
                    │  (3 consumers)       │
                    │  tripCreatedConsumer │
                    │  passportExpiring    │
                    │  assistanceRequested │
                    └──────────┬───────────┘
                               │
                    calls alertService.createAlert()
                               │
                    writes to ALERTS_TABLE
                               │
                    publishes ALERT_GENERATED
```

---

## Full Service Connection Map

```
Client (Browser/App)
        │
        ▼
  API Gateway ──────────────────────────────────────────────────────┐
        │                                                            │
   /auth/*         /profiles/*    /trips/*     /alerts/*   /documents/*  /assistance/*
        │               │              │            │            │              │
        ▼               ▼              ▼            ▼            ▼              ▼
  auth-service   profile-service  travel-service  alert-service  document-service  assistance-service
        │               │              │            │            │              │
     Cognito       DynamoDB       DynamoDB       DynamoDB    DynamoDB       DynamoDB
                  PROFILES_TABLE  TRIPS_TABLE   ALERTS_TABLE PASSPORTS_TABLE ASSISTANCE_TABLE
                                     │                           │              │
                                     └──────────────────────────►│◄─────────────┘
                                          EventBridge (events)   │
                                                                  │
                                              (consumers in alert-service)
```

---

## Environment Variables

### Auth Service
| Variable | Description |
|---|---|
| `COGNITO_USER_POOL_ID` | Cognito User Pool ID |
| `COGNITO_USER_POOL_CLIENT_ID` | Cognito App Client ID |
| `AWS_REGION` | AWS region (e.g. `us-east-1`) |

### Profile Service
| Variable | Description |
|---|---|
| `PROFILES_TABLE` | DynamoDB table name |
| `JWT_SECRET` | Secret for verifying JWTs |
| `AWS_REGION` | AWS region |

### Travel Service
| Variable | Description |
|---|---|
| `TRIPS_TABLE` | DynamoDB table name |
| `EVENT_BUS_NAME` | EventBridge bus name |
| `JWT_SECRET` | JWT verification secret |
| `AWS_REGION` | AWS region |

### Alert Service
| Variable | Description |
|---|---|
| `ALERTS_TABLE` | DynamoDB table name |
| `EVENT_BUS_NAME` | EventBridge bus name |
| `JWT_SECRET` | JWT verification secret |
| `AWS_REGION` | AWS region |

### Document Service
| Variable | Description |
|---|---|
| `PASSPORTS_TABLE` | DynamoDB table name |
| `EVENT_BUS_NAME` | EventBridge bus name |
| `JWT_SECRET` | JWT verification secret |
| `AWS_REGION` | AWS region |

### Assistance Service
| Variable | Description |
|---|---|
| `ASSISTANCE_TABLE` | DynamoDB table name |
| `EVENT_BUS_NAME` | EventBridge bus name |
| `JWT_SECRET` | JWT verification secret |
| `AWS_REGION` | AWS region |

---

## Local Development

### Prerequisites
- Node.js 18+
- AWS CLI configured (`aws configure`)
- Docker (for local DynamoDB)

### Install dependencies

```bash
cd services/auth-service && npm install
cd services/profile-service && npm install
cd services/travel-service && npm install
cd services/alert-service && npm install
cd services/document-service && npm install
cd services/assistance-service && npm install
```

### Run services locally

Each service exposes an Express server. Start them individually:

```bash
# Terminal 1
cd services/auth-service && npm start

# Terminal 2
cd services/travel-service && npm start

# ... and so on
```

### Environment setup

Copy `.env.example` to `.env` in each service directory and fill in your values. For local testing, you can use:
- [LocalStack](https://github.com/localstack/localstack) for DynamoDB, EventBridge, S3
- [DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.html) for database only

---

## Key Architectural Principles

1. **No shared databases** — each service owns its own DynamoDB table(s)
2. **Events over direct calls** — services communicate through EventBridge, not HTTP-to-HTTP
3. **Stateless handlers** — no in-memory state; all state in DynamoDB
4. **JWT-based auth** — Cognito issues tokens; all services verify them independently
5. **Idempotent consumers** — EventBridge consumers check for duplicates before writing
6. **Structured logging** — all logs are JSON to stdout → CloudWatch

---

## See Also

- [README-AWS.md](README-AWS.md) — Detailed AWS service mapping per function
