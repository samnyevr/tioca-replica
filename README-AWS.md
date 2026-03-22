# AWS Architecture Reference — Tioca Platform

This document maps every function, handler, and service module in the Tioca codebase to the AWS resource(s) it interacts with. Use it as a deployment checklist, an IAM scoping guide, and a cross-service dependency map.

---

## 1. AWS Architecture Overview

Tioca is a travel-assistance platform structured as six independent microservices. Each service runs as an **AWS Lambda** function fronted by **AWS API Gateway**. Services communicate asynchronously through **AWS EventBridge**. User identity is managed by **AWS Cognito**. All persistent state lives in **AWS DynamoDB**. Structured JSON logs are captured by **AWS CloudWatch Logs**. A static frontend (not yet implemented) is intended to be hosted on **AWS S3** with **AWS CloudFront** as the CDN.

```
Browser / Mobile Client
        |
        v
  CloudFront CDN  <--->  S3 (static frontend assets)
        |
        v
  API Gateway (one REST API per service, or a single API with resource-path routing)
        |
        |--- /auth/*        --> Lambda: auth-service
        |--- /profiles/*    --> Lambda: profile-service
        |--- /trips/*       --> Lambda: travel-service
        |--- /documents/*   --> Lambda: document-service
        |--- /assistance/*  --> Lambda: assistance-service
        |--- /alerts/*      --> Lambda: alert-service
        |
        v
  DynamoDB (one table per domain)
        |
        v
  EventBridge custom event bus  "tioca-event-bus"
        |
        |--- Rule: TRIP_CREATED        --> Lambda: alert-service/tripCreatedConsumer
        |--- Rule: PASSPORT_EXPIRING   --> Lambda: alert-service/passportExpiringConsumer
        |--- Rule: ASSISTANCE_REQUESTED--> Lambda: alert-service/assistanceRequestedConsumer
        |
  CloudWatch Scheduled Rule (cron)
        |
        v
  Lambda: document-service/checkExpiry  (scans PASSPORTS_TABLE, publishes PASSPORT_EXPIRING)
```

---

## 2. AWS Services — Detailed Breakdown

### 2.1 AWS Cognito

**What it does in this project:**
Cognito acts as the sole identity provider. The auth-service calls the Cognito User Pools API directly from Lambda using the AWS SDK v3 `@aws-sdk/client-cognito-identity-provider`. No custom user table is maintained for credentials — Cognito owns the username/password lifecycle.

After a successful `InitiateAuth`, Cognito returns an `IdToken`, `AccessToken`, and `RefreshToken`. Downstream services verify the `IdToken` as a Bearer JWT against `JWT_SECRET` via the shared `authMiddleware`. The `sub` claim from the decoded token is used throughout the platform as the canonical `userId`.

**Handlers that call Cognito:**

| File | Handler function | Cognito SDK Command | Purpose |
|---|---|---|---|
| `services/auth-service/src/handlers/register.js` | `register` | `SignUpCommand` | Creates a new Cognito user; sets `email` and `name` attributes; leaves the account unconfirmed until email verification |
| `services/auth-service/src/handlers/login.js` | `login` | `InitiateAuthCommand` (flow: `USER_PASSWORD_AUTH`) | Authenticates credentials and returns `AccessToken`, `IdToken`, `RefreshToken` |
| `services/auth-service/src/handlers/verify.js` | `verify` | `ConfirmSignUpCommand` | Confirms the user's email address using the 6-digit code sent by Cognito |

**Required environment variables:**

| Variable | Points to |
|---|---|
| `COGNITO_USER_POOL_CLIENT_ID` | App client ID of the Cognito User Pool client (must have `USER_PASSWORD_AUTH` enabled) |
| `AWS_REGION` | AWS region where the User Pool was created (defaults to `us-east-1`) |

**Note on JWT verification:**
All non-auth routes apply `shared/middleware/authMiddleware.js`, which calls `jwt.verify(token, JWT_SECRET)`. In a production deployment, `JWT_SECRET` should be the Cognito User Pool's JWKS public key (or you should switch to a JWKS-based verifier). The current implementation uses a symmetric `JWT_SECRET` env var for simplicity.

---

### 2.2 AWS DynamoDB

**What it does in this project:**
DynamoDB is the sole persistence layer for all five domain tables. The shared `dynamoClient.js` instantiates a single `DynamoDBDocumentClient` that is reused across all services. All tables use on-demand (pay-per-request) billing unless otherwise configured.

#### Table: PROFILES_TABLE

- **Owner service:** profile-service
- **Primary key:** `userId` (String, partition key — no sort key)
- **GSIs:** none (all access is by `userId` primary key)
- **DynamoDB operations:**

| Handler / Service method | Operation | Description |
|---|---|---|
| `profileService.createProfile()` | `PutCommand` (with `attribute_not_exists(userId)` condition) | Inserts a new profile; fails with 409 if `userId` already exists |
| `profileService.getProfile(userId)` | `GetCommand` | Fetches profile by primary key |
| `profileService.updateProfile(userId, updates)` | `UpdateCommand` (with `attribute_exists(userId)` condition) | Updates allowed fields: `email`, `name`, `phoneNumber`, `nationality`, `dateOfBirth`; fails 404 if not found |
| `profileService.deleteProfile(userId)` | `DeleteCommand` (with `attribute_exists(userId)` condition) | Hard deletes; method exists but is not wired to any HTTP route |

- **Env var:** `PROFILES_TABLE`

---

#### Table: TRIPS_TABLE

- **Owner service:** travel-service
- **Primary key:** `id` (UUID String, partition key — no sort key)
- **GSIs:** `userId-index` — partition key `userId` (used by `listTripsByUser` to query all trips for a user without scanning)
- **DynamoDB operations:**

| Handler / Service method | Operation | Description |
|---|---|---|
| `tripService.createTrip()` | `PutCommand` | Inserts a new trip record; also publishes `TRIP_CREATED` to EventBridge |
| `tripService.getTrip(id)` | `GetCommand` | Fetches by primary key `id` |
| `tripService.listTripsByUser(userId)` | `QueryCommand` on `userId-index` | Returns all trips belonging to a user, sorted by DynamoDB default order |
| `tripService.updateTrip(id, updates)` | `UpdateCommand` (with `attribute_exists(id)` condition) | Updates: `destinationCountry`, `startDate`, `endDate`, `purpose`, `status` |
| `tripService.deleteTrip(id)` | Delegates to `updateTrip(id, { status: 'cancelled' })` | Soft delete — sets status to `cancelled`, does not remove the item |

- **Env var:** `TRIPS_TABLE`

---

#### Table: ALERTS_TABLE

- **Owner service:** alert-service
- **Primary key:** `id` (UUID String, partition key — no sort key)
- **GSIs:** `userId-index` — partition key `userId`, sorted in reverse chronological order (`ScanIndexForward: false`) so the most recent alerts are returned first
- **DynamoDB operations:**

| Handler / Service method | Operation | Description |
|---|---|---|
| `alertService.createAlert()` | `PutCommand` | Inserts a new alert record; also publishes `ALERT_GENERATED` to EventBridge |
| `alertService.getAlertsByUser(userId)` | `QueryCommand` on `userId-index` | Returns all alerts for a user, newest first |
| `alertService.markAsRead(id)` | `UpdateCommand` (with `attribute_exists(id)` condition) | Sets `read = true`; returns 404 if alert does not exist |

- **Env var:** `ALERTS_TABLE`

---

#### Table: PASSPORTS_TABLE

- **Owner service:** document-service
- **Primary key:** `userId` (String, partition key — one passport record per user)
- **GSIs:** none (all CRUD access is by `userId` primary key; the expiry scan uses `ScanCommand` across the whole table)
- **DynamoDB operations:**

| Handler / Service method | Operation | Description |
|---|---|---|
| `documentService.createPassport()` | `PutCommand` (with `attribute_not_exists(userId)` condition) | Inserts passport; fails 409 if user already has one |
| `documentService.getPassport(userId)` | `GetCommand` | Fetches by primary key `userId` |
| `documentService.updatePassport(userId, updates)` | `UpdateCommand` (with `attribute_exists(userId)` condition) | Updates: `passportNumber`, `issuingCountry`, `issueDate`, `expirationDate`, `status` |
| `documentService.checkExpiringPassports()` | `ScanCommand` with `FilterExpression` | Full-table scan; filters to passports where `expirationDate` is between today and 90 days from now; publishes `PASSPORT_EXPIRING` for each match |

- **Env var:** `PASSPORTS_TABLE`

> **Performance note:** `checkExpiringPassports` uses a full-table `ScanCommand`. At scale, add a GSI on `expirationDate` and switch to a `QueryCommand` with a date range to avoid scanning the entire table on every scheduled invocation.

---

#### Table: ASSISTANCE_TABLE

- **Owner service:** assistance-service
- **Primary key:** `id` (UUID String, partition key — no sort key)
- **GSIs:** `userId-index` — partition key `userId`, with `ScanIndexForward: false` so the most recent requests surface first
- **DynamoDB operations:**

| Handler / Service method | Operation | Description |
|---|---|---|
| `assistanceService.createRequest()` | `PutCommand` | Inserts a new request; also publishes `ASSISTANCE_REQUESTED` to EventBridge |
| `assistanceService.getRequest(id)` | `GetCommand` | Fetches by primary key `id` |
| `assistanceService.listRequestsByUser(userId)` | `QueryCommand` on `userId-index` | Returns all requests for a user, newest first |
| `assistanceService.updateRequestStatus(id, status)` | `UpdateCommand` (with `attribute_exists(id)` condition) | Updates `status` field only; valid values: `open`, `in_progress`, `resolved`, `closed` |

- **Env var:** `ASSISTANCE_TABLE`

---

### 2.3 AWS EventBridge

**What it does in this project:**
EventBridge is the asynchronous backbone of the platform. Three domain services publish domain events to a single custom event bus. The alert-service subscribes to those events through three separate EventBridge Rules, each routing to a dedicated consumer Lambda.

**Event bus name:** configured via env var `EVENT_BUS_NAME` (e.g., `tioca-event-bus`)
**Event source field:** all events use the fixed source string `tioca.platform`

The shared module `shared/events/eventPublisher.js` wraps `PutEventsCommand` from `@aws-sdk/client-eventbridge`. If `EVENT_BUS_NAME` is not set, the publisher logs a warning and silently skips publication (no error is thrown to the caller).

#### Publishers

| Service | Method that calls `publishEvent` | Event type (`DetailType`) | Trigger |
|---|---|---|---|
| travel-service | `tripService.createTrip()` | `TRIP_CREATED` | Every successful trip creation via `POST /trips` |
| document-service | `documentService.checkExpiringPassports()` | `PASSPORT_EXPIRING` | Once per passport found expiring within 90 days during scheduled scan |
| assistance-service | `assistanceService.createRequest()` | `ASSISTANCE_REQUESTED` | Every successful assistance request via `POST /assistance` |
| alert-service | `alertService.createAlert()` | `ALERT_GENERATED` | Every time any consumer creates an alert (published for observability/further chaining) |

#### Consumers (EventBridge Rules → Lambda)

| EventBridge Rule (suggested name) | Event pattern | Target Lambda file | What it does |
|---|---|---|---|
| `tioca-trip-created-rule` | `{ "source": ["tioca.platform"], "detail-type": ["TRIP_CREATED"] }` | `alert-service/src/handlers/consumers/tripCreatedConsumer.js` | Creates an alert of type `trip`, severity `low`, confirming the trip was registered |
| `tioca-passport-expiring-rule` | `{ "source": ["tioca.platform"], "detail-type": ["PASSPORT_EXPIRING"] }` | `alert-service/src/handlers/consumers/passportExpiringConsumer.js` | Creates a `passport` type alert; severity is dynamically set: `high` if ≤30 days, `medium` if ≤60 days, `low` otherwise |
| `tioca-assistance-requested-rule` | `{ "source": ["tioca.platform"], "detail-type": ["ASSISTANCE_REQUESTED"] }` | `alert-service/src/handlers/consumers/assistanceRequestedConsumer.js` | Creates an `assistance` type alert; severity is `high` for `medical`/`evacuation` issue types, `medium` otherwise |

**Required environment variable (all Lambda functions that publish):**

| Variable | Points to |
|---|---|
| `EVENT_BUS_NAME` | Name or ARN of the custom EventBridge event bus |

---

### 2.4 AWS Lambda

**What it does in this project:**
Lambda is the compute layer. There are three categories of Lambda handler in this codebase:

#### Category 1: API Gateway Handlers (`lambda.js`)

Each service's `lambda.js` wraps an Express app using `serverless-http`, producing a single exported `handler` function that API Gateway invokes. The entire Express routing tree (including `authMiddleware`) runs inside that single Lambda entry point.

| File | Exported symbol | Serves |
|---|---|---|
| `services/auth-service/src/lambda.js` | `handler` | All routes under `/auth/` |
| `services/profile-service/src/lambda.js` | `handler` | All routes under `/profiles/` |
| `services/travel-service/src/lambda.js` | `handler` | All routes under `/trips/` |
| `services/document-service/src/lambda.js` | `handler` | All routes under `/documents/` |
| `services/assistance-service/src/lambda.js` | `handler` | All routes under `/assistance/` |
| `services/alert-service/src/lambda.js` | `handler` | All routes under `/alerts/` |

#### Category 2: EventBridge Consumer Handlers (`consumers/*.js`)

These are standalone Lambda functions. They are not Express apps — they export a raw `handler(event)` function that receives an EventBridge event object and call into `alertService.createAlert`.

| File | Exported symbol | Triggered by |
|---|---|---|
| `services/alert-service/src/handlers/consumers/tripCreatedConsumer.js` | `handler` | EventBridge rule matching `TRIP_CREATED` |
| `services/alert-service/src/handlers/consumers/passportExpiringConsumer.js` | `handler` | EventBridge rule matching `PASSPORT_EXPIRING` |
| `services/alert-service/src/handlers/consumers/assistanceRequestedConsumer.js` | `handler` | EventBridge rule matching `ASSISTANCE_REQUESTED` |

#### Category 3: Scheduled Handler (`checkExpiry.js`)

| File | Exported symbol | Triggered by |
|---|---|---|
| `services/document-service/src/handlers/checkExpiry.js` | `handler` | CloudWatch Events / EventBridge Scheduler (cron rule) |

---

### 2.5 AWS API Gateway

**What it does in this project:**
API Gateway is the HTTP entry point for all client-facing traffic. Each service's Lambda is integrated using **Lambda Proxy Integration**, which passes the raw HTTP request to `serverless-http` and returns the response verbatim.

**Recommended routing structure (one API, path-based routing):**

| API Gateway Resource Path | HTTP Methods | Target Lambda |
|---|---|---|
| `/auth/register` | `POST` | auth-service `handler` |
| `/auth/login` | `POST` | auth-service `handler` |
| `/auth/verify` | `POST` | auth-service `handler` |
| `/profiles` | `POST` | profile-service `handler` |
| `/profiles/{userId}` | `GET`, `PUT` | profile-service `handler` |
| `/trips` | `POST`, `GET` | travel-service `handler` |
| `/trips/{id}` | `GET`, `PUT`, `DELETE` | travel-service `handler` |
| `/documents` | `POST` | document-service `handler` |
| `/documents/{userId}` | `GET`, `PUT` | document-service `handler` |
| `/assistance` | `POST`, `GET` | assistance-service `handler` |
| `/assistance/{id}` | `GET` | assistance-service `handler` |
| `/assistance/{id}/status` | `PATCH` | assistance-service `handler` |
| `/alerts` | `GET` | alert-service `handler` |
| `/alerts/{id}/read` | `PATCH` | alert-service `handler` |

**Authorization:** API Gateway itself does not enforce auth. The shared `authMiddleware.js` runs inside each Lambda and validates the `Authorization: Bearer <token>` header using `JWT_SECRET`. The `/auth/*` routes do not apply this middleware.

---

### 2.6 AWS S3 + CloudFront

**What it does in this project (planned):**
S3 will host the compiled static frontend assets (HTML, CSS, JS bundles). CloudFront will serve as the CDN layer in front of the S3 bucket, providing:

- HTTPS termination and SSL certificate management via AWS Certificate Manager
- Edge caching to reduce latency globally
- Origin Access Control (OAC) so the S3 bucket is not publicly accessible directly
- Cache invalidation for deployments

**Deployment pattern (not yet implemented):**
1. Build the frontend (e.g., `npm run build`)
2. Upload the `build/` or `dist/` directory to an S3 bucket with static website hosting disabled (CloudFront-only access)
3. Configure a CloudFront distribution with the S3 bucket as the origin and an OAC policy
4. Point the SPA's API base URL at the API Gateway endpoint
5. On each redeploy, run `aws cloudfront create-invalidation --distribution-id <ID> --paths "/*"`

No S3 or CloudFront SDK calls exist in the current codebase.

---

### 2.7 AWS CloudWatch

**What it does in this project:**
CloudWatch automatically captures all `stdout` output from Lambda executions into a log group named `/aws/lambda/<function-name>`. The shared `shared/utils/logger.js` emits every log entry as a single-line JSON object to `stdout` via `console.log(JSON.stringify(entry))`. This makes each log line parseable as a structured CloudWatch Logs Insights query or a metric filter.

**Log entry shape:**
```json
{
  "level": "info|warn|error",
  "message": "Human-readable description",
  "timestamp": "2026-03-18T12:00:00.000Z",
  ...additionalMetaFields
}
```

**CloudWatch integrations:**
- Every Lambda execution writes to its own log group automatically (no configuration needed)
- Use CloudWatch Logs Insights to query across all services by `level`, `message`, or any meta field
- Create CloudWatch Metric Filters on `level = "error"` to drive alarms on error rate per service
- The `checkExpiry` handler logs `passportsProcessed` count on each run — create a Metric Filter on this field to track the nightly scan

---

## 3. Function → AWS Service Mapping Table

| Function / Handler | Cognito | DynamoDB Table(s) | EventBridge (Publish) | EventBridge (Consume) | CloudWatch Logs |
|---|---|---|---|---|---|
| `register` (auth-service) | SignUp | — | — | — | Yes |
| `login` (auth-service) | InitiateAuth | — | — | — | Yes |
| `verify` (auth-service) | ConfirmSignUp | — | — | — | Yes |
| `createProfile` (profile-service) | — | PROFILES_TABLE (Put) | — | — | Yes |
| `getProfile` (profile-service) | — | PROFILES_TABLE (Get) | — | — | Yes |
| `updateProfile` (profile-service) | — | PROFILES_TABLE (Update) | — | — | Yes |
| `createTrip` (travel-service) | — | TRIPS_TABLE (Put) | TRIP_CREATED | — | Yes |
| `getTrip` (travel-service) | — | TRIPS_TABLE (Get) | — | — | Yes |
| `listTrips` (travel-service) | — | TRIPS_TABLE (Query GSI) | — | — | Yes |
| `updateTrip` (travel-service) | — | TRIPS_TABLE (Update) | — | — | Yes |
| `deleteTrip` (travel-service) | — | TRIPS_TABLE (Update) | — | — | Yes |
| `createPassport` (document-service) | — | PASSPORTS_TABLE (Put) | — | — | Yes |
| `getPassport` (document-service) | — | PASSPORTS_TABLE (Get) | — | — | Yes |
| `updatePassport` (document-service) | — | PASSPORTS_TABLE (Update) | — | — | Yes |
| `checkExpiry` (document-service) | — | PASSPORTS_TABLE (Scan) | PASSPORT_EXPIRING | — | Yes |
| `createRequest` (assistance-service) | — | ASSISTANCE_TABLE (Put) | ASSISTANCE_REQUESTED | — | Yes |
| `getRequest` (assistance-service) | — | ASSISTANCE_TABLE (Get) | — | — | Yes |
| `listRequests` (assistance-service) | — | ASSISTANCE_TABLE (Query GSI) | — | — | Yes |
| `updateStatus` (assistance-service) | — | ASSISTANCE_TABLE (Update) | — | — | Yes |
| `getAlerts` (alert-service) | — | ALERTS_TABLE (Query GSI) | — | — | Yes |
| `markRead` (alert-service) | — | ALERTS_TABLE (Update) | — | — | Yes |
| `tripCreatedConsumer` (alert-service) | — | ALERTS_TABLE (Put) | ALERT_GENERATED | TRIP_CREATED | Yes |
| `passportExpiringConsumer` (alert-service) | — | ALERTS_TABLE (Put) | ALERT_GENERATED | PASSPORT_EXPIRING | Yes |
| `assistanceRequestedConsumer` (alert-service) | — | ALERTS_TABLE (Put) | ALERT_GENERATED | ASSISTANCE_REQUESTED | Yes |

---

## 4. EventBridge Rules — Event Pattern to Consumer Lambda

| Rule name (suggested) | Event pattern JSON | Consumer Lambda handler file | Consumer creates |
|---|---|---|---|
| `tioca-trip-created-rule` | `{"source":["tioca.platform"],"detail-type":["TRIP_CREATED"]}` | `alert-service/src/handlers/consumers/tripCreatedConsumer.js` | Alert: type=`trip`, severity=`low` |
| `tioca-passport-expiring-rule` | `{"source":["tioca.platform"],"detail-type":["PASSPORT_EXPIRING"]}` | `alert-service/src/handlers/consumers/passportExpiringConsumer.js` | Alert: type=`passport`, severity=`high/medium/low` based on days until expiry |
| `tioca-assistance-requested-rule` | `{"source":["tioca.platform"],"detail-type":["ASSISTANCE_REQUESTED"]}` | `alert-service/src/handlers/consumers/assistanceRequestedConsumer.js` | Alert: type=`assistance`, severity=`high` for medical/evacuation, `medium` otherwise |
| `tioca-check-expiry-schedule` | Schedule expression: e.g. `cron(0 2 * * ? *)` | `document-service/src/handlers/checkExpiry.js` | Scans PASSPORTS_TABLE and emits `PASSPORT_EXPIRING` events |

**Detail payload shapes:**

`TRIP_CREATED` detail:
```json
{ "id": "<uuid>", "userId": "<sub>", "destinationCountry": "...", "startDate": "...", "endDate": "...", "status": "planned", "createdAt": "...", "updatedAt": "..." }
```

`PASSPORT_EXPIRING` detail:
```json
{ "userId": "<sub>", "passportNumber": "...", "expirationDate": "YYYY-MM-DD", "daysUntilExpiry": 45, "issuingCountry": "..." }
```

`ASSISTANCE_REQUESTED` detail:
```json
{ "id": "<uuid>", "userId": "<sub>", "location": "...", "issueType": "medical|legal|lost_documents|evacuation|other", "description": "...", "status": "open", "createdAt": "...", "updatedAt": "..." }
```

`ALERT_GENERATED` detail:
```json
{ "id": "<uuid>", "userId": "<sub>", "type": "trip|passport|assistance|general", "message": "...", "severity": "low|medium|high", "sourceEventType": "...", "relatedEntityId": "...", "read": false, "createdAt": "..." }
```

---

## 5. IAM Permissions Required per Lambda Function

Each Lambda execution role should follow least-privilege. The tables below list the minimum IAM actions needed.

### auth-service Lambda

| IAM Action | Resource |
|---|---|
| `cognito-idp:SignUp` | `arn:aws:cognito-idp:<region>:<account>:userpool/<user-pool-id>` |
| `cognito-idp:InitiateAuth` | Same User Pool |
| `cognito-idp:ConfirmSignUp` | Same User Pool |
| `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` | `arn:aws:logs:<region>:<account>:log-group:/aws/lambda/auth-service:*` |

### profile-service Lambda

| IAM Action | Resource |
|---|---|
| `dynamodb:PutItem` | `arn:aws:dynamodb:<region>:<account>:table/<PROFILES_TABLE>` |
| `dynamodb:GetItem` | Same table |
| `dynamodb:UpdateItem` | Same table |
| `dynamodb:DeleteItem` | Same table |
| `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` | Profile-service log group |

### travel-service Lambda

| IAM Action | Resource |
|---|---|
| `dynamodb:PutItem` | `arn:aws:dynamodb:<region>:<account>:table/<TRIPS_TABLE>` |
| `dynamodb:GetItem` | Same table |
| `dynamodb:UpdateItem` | Same table |
| `dynamodb:Query` | `arn:aws:dynamodb:<region>:<account>:table/<TRIPS_TABLE>/index/userId-index` |
| `events:PutEvents` | `arn:aws:events:<region>:<account>:event-bus/<EVENT_BUS_NAME>` |
| `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` | Travel-service log group |

### document-service API Lambda (createPassport / getPassport / updatePassport)

| IAM Action | Resource |
|---|---|
| `dynamodb:PutItem` | `arn:aws:dynamodb:<region>:<account>:table/<PASSPORTS_TABLE>` |
| `dynamodb:GetItem` | Same table |
| `dynamodb:UpdateItem` | Same table |
| `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` | Document-service log group |

### document-service checkExpiry Lambda (separate function)

| IAM Action | Resource |
|---|---|
| `dynamodb:Scan` | `arn:aws:dynamodb:<region>:<account>:table/<PASSPORTS_TABLE>` |
| `events:PutEvents` | `arn:aws:events:<region>:<account>:event-bus/<EVENT_BUS_NAME>` |
| `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` | Document-service log group |

### assistance-service Lambda

| IAM Action | Resource |
|---|---|
| `dynamodb:PutItem` | `arn:aws:dynamodb:<region>:<account>:table/<ASSISTANCE_TABLE>` |
| `dynamodb:GetItem` | Same table |
| `dynamodb:UpdateItem` | Same table |
| `dynamodb:Query` | `arn:aws:dynamodb:<region>:<account>:table/<ASSISTANCE_TABLE>/index/userId-index` |
| `events:PutEvents` | `arn:aws:events:<region>:<account>:event-bus/<EVENT_BUS_NAME>` |
| `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` | Assistance-service log group |

### alert-service API Lambda (getAlerts / markRead)

| IAM Action | Resource |
|---|---|
| `dynamodb:Query` | `arn:aws:dynamodb:<region>:<account>:table/<ALERTS_TABLE>/index/userId-index` |
| `dynamodb:UpdateItem` | `arn:aws:dynamodb:<region>:<account>:table/<ALERTS_TABLE>` |
| `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` | Alert-service log group |

### alert-service Consumer Lambdas (tripCreatedConsumer, passportExpiringConsumer, assistanceRequestedConsumer)

All three consumer Lambdas share the same permission profile:

| IAM Action | Resource |
|---|---|
| `dynamodb:PutItem` | `arn:aws:dynamodb:<region>:<account>:table/<ALERTS_TABLE>` |
| `events:PutEvents` | `arn:aws:events:<region>:<account>:event-bus/<EVENT_BUS_NAME>` (for `ALERT_GENERATED`) |
| `logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents` | Alert-service log group |

Additionally, EventBridge needs permission to invoke each consumer Lambda. Attach a **resource-based policy** to each consumer Lambda function:
```json
{
  "Effect": "Allow",
  "Principal": { "Service": "events.amazonaws.com" },
  "Action": "lambda:InvokeFunction",
  "Resource": "arn:aws:lambda:<region>:<account>:function:<consumer-function-name>",
  "Condition": {
    "ArnLike": { "AWS:SourceArn": "arn:aws:events:<region>:<account>:rule/<EVENT_BUS_NAME>/<rule-name>" }
  }
}
```

---

## 6. Environment Variable Table per Service

### auth-service

| Variable | Required | AWS Resource it points to | Example value |
|---|---|---|---|
| `AWS_REGION` | No (defaults `us-east-1`) | Cognito User Pool region | `us-east-1` |
| `COGNITO_USER_POOL_CLIENT_ID` | Yes | Cognito App Client ID | `3abc123xyz...` |
| `JWT_SECRET` | Yes (consumed by authMiddleware in other services; not used in auth handlers themselves) | Symmetric secret for JWT verification | Set to Cognito JWKS-derived secret or a strong random string |
| `PORT` | No (local dev only) | — | `3001` |

### profile-service

| Variable | Required | AWS Resource it points to | Example value |
|---|---|---|---|
| `AWS_REGION` | No (defaults `us-east-1`) | DynamoDB region | `us-east-1` |
| `PROFILES_TABLE` | Yes | DynamoDB table name for user profiles | `tioca-profiles` |
| `JWT_SECRET` | Yes | Used by `authMiddleware` to verify Bearer tokens | Must match auth-service issuer secret |
| `PORT` | No (local dev only) | — | `3002` |

### travel-service

| Variable | Required | AWS Resource it points to | Example value |
|---|---|---|---|
| `AWS_REGION` | No (defaults `us-east-1`) | DynamoDB + EventBridge region | `us-east-1` |
| `TRIPS_TABLE` | Yes | DynamoDB table name for trips | `tioca-trips` |
| `EVENT_BUS_NAME` | Yes | Custom EventBridge event bus name | `tioca-event-bus` |
| `JWT_SECRET` | Yes | Used by `authMiddleware` | Must match auth-service |
| `PORT` | No (local dev only) | — | `3003` |

### document-service

| Variable | Required | AWS Resource it points to | Example value |
|---|---|---|---|
| `AWS_REGION` | No (defaults `us-east-1`) | DynamoDB + EventBridge region | `us-east-1` |
| `PASSPORTS_TABLE` | Yes | DynamoDB table name for passports | `tioca-passports` |
| `EVENT_BUS_NAME` | Yes | Custom EventBridge event bus name | `tioca-event-bus` |
| `JWT_SECRET` | Yes | Used by `authMiddleware` (API routes) | Must match auth-service |
| `PORT` | No (local dev only) | — | `3005` |

### assistance-service

| Variable | Required | AWS Resource it points to | Example value |
|---|---|---|---|
| `AWS_REGION` | No (defaults `us-east-1`) | DynamoDB + EventBridge region | `us-east-1` |
| `ASSISTANCE_TABLE` | Yes | DynamoDB table name for assistance requests | `tioca-assistance` |
| `EVENT_BUS_NAME` | Yes | Custom EventBridge event bus name | `tioca-event-bus` |
| `JWT_SECRET` | Yes | Used by `authMiddleware` | Must match auth-service |
| `PORT` | No (local dev only) | — | `3006` |

### alert-service (API Lambda + all consumer Lambdas)

| Variable | Required | AWS Resource it points to | Example value |
|---|---|---|---|
| `AWS_REGION` | No (defaults `us-east-1`) | DynamoDB + EventBridge region | `us-east-1` |
| `ALERTS_TABLE` | Yes | DynamoDB table name for alerts | `tioca-alerts` |
| `EVENT_BUS_NAME` | Yes | Custom EventBridge event bus name (for publishing `ALERT_GENERATED`) | `tioca-event-bus` |
| `JWT_SECRET` | Yes | Used by `authMiddleware` (API routes only; consumer Lambdas do not use it) | Must match auth-service |
| `PORT` | No (local dev only) | — | `3004` |

---

## 7. DynamoDB Table Creation Reference

The following table summarizes the `aws dynamodb create-table` configuration implied by the code:

| Table env var | Suggested table name | PK (type) | SK | GSI name | GSI PK |
|---|---|---|---|---|---|
| `PROFILES_TABLE` | `tioca-profiles` | `userId` (S) | — | — | — |
| `TRIPS_TABLE` | `tioca-trips` | `id` (S) | — | `userId-index` | `userId` (S) |
| `ALERTS_TABLE` | `tioca-alerts` | `id` (S) | — | `userId-index` | `userId` (S) |
| `PASSPORTS_TABLE` | `tioca-passports` | `userId` (S) | — | — | — |
| `ASSISTANCE_TABLE` | `tioca-assistance` | `id` (S) | — | `userId-index` | `userId` (S) |

For `TRIPS_TABLE`, `ALERTS_TABLE`, and `ASSISTANCE_TABLE`, include a sort key of `createdAt` (S) on the GSI if you want to take advantage of `ScanIndexForward: false` ordering. Without a sort key on the GSI, DynamoDB returns items in an unspecified order.
