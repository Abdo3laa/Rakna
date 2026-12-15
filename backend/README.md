# Rakna Backend

TypeScript API and worker services for accounts, vehicles, reservations, parking sessions, payments, gate decisions, device status, notifications, and live updates. The backend consumes MQTT messages from edge devices and processes asynchronous work with BullMQ and Redis.

## Requirements

- Node.js and npm
- MySQL-compatible database configured for the Prisma schema
- MongoDB for event/device documents
- Redis for BullMQ and Socket.IO coordination
- Firebase Admin service-account configuration
- AWS IoT endpoint plus provisioned device key, certificate, and CA certificate files

## Configuration

Copy `.env.example` to `.env` and replace every placeholder with local values. `JWT_SECRET` must be at least 32 bytes. Certificate and private-key paths must refer to files stored outside this repository. The API reads Firebase Admin credentials from `FIREBASE_ADMIN_PRIVATE_KEY`.

## Install and build

    npm install
    npx prisma generate
    npm run build

Apply the Prisma migrations for your configured database before starting the API. Do not run seed or stress scripts against production data.

## Run

    npm start

Start the asynchronous worker in a second process:

    npm run worker

The API listens on `PORT` (default 3000). Redis, MongoDB, database, Firebase, and AWS IoT services must be reachable before the corresponding features can operate.

## Source layout

- `src/routes/` - API routes for client, admin, and public workflows
- `src/workerProcessors/` - reservation, gate, slot, payment, and session event processors
- `src/workers/` and `src/queues/` - background consumers and BullMQ queues
- `src/db&init/` - MongoDB, MQTT, Redis, and Socket.IO connections
- `prisma/` - relational schema, migrations, and development seed scripts

The build does not copy certificates into `dist`; deployments must provide them through the configured external file paths.
