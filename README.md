# Rakna - Smart Parking and Vehicle Intelligence

**Computer vision · Edge inference · IoT · Full-stack integration**

[ML pipeline](docs/ML_PIPELINE.md) · [Backend setup](backend/README.md) · [Mobile setup](frontend/README.md) · [Raspberry Pi setup](ml/README.md)

Rakna is an IoT smart-parking graduation project that connects mobile reservations, license-plate recognition, gate authorization, live garage tracking, and parking-session management. The system was built across a React Native app, a TypeScript backend, and Raspberry Pi computer-vision services.

**My role:** Machine Learning Team Lead. I led the computer-vision pipeline and coordinated the interface between edge inference, MQTT events, and backend parking sessions.

## One-minute explainer

[![Rakna animated system walkthrough](docs/media/Rakna-preview.png)](docs/media/Rakna-60s-Explainer.mp4)

[Watch or download the 60-second video](https://github.com/Abdo3laa/Rakna/raw/refs/heads/main/docs/media/Rakna-60s-Explainer.mp4). English on-screen explanations, 720p, 30 fps. This silent animated walkthrough illustrates the system workflow; it is not footage of a running deployment.

## At a glance

| Area | Implementation |
| --- | --- |
| Contribution | ML Team Lead for the graduation project |
| Recognition | Plate localization and character OCR at the gate |
| Tracking | Garage vehicle detector, SORT, entry-line association, and parking mask |
| Integration | MQTT events, reservations, access decisions, and parking sessions |
| Reported result | >95% plate-recognition accuracy; evaluation details below |

## Project highlights

- Reservation flow checks parking availability and assigns an available space.
- Entry and exit cameras recognize Egyptian license plates so the backend can validate reservations and close parking sessions.
- A garage camera detects and tracks vehicles, associates a recognized plate with a parking-space region, and emits occupancy events.
- Raspberry Pi services use TensorFlow Lite YOLO models, OpenCV, SORT tracking, MQTT, and a local SQLite event buffer.
- The project evaluation reported over 95% license-plate recognition accuracy on Egyptian plates. The source repository does not include the evaluation dataset or split, so this is reported as a project result rather than a reproducible benchmark.

## System flow

```mermaid
sequenceDiagram
    actor Driver
    participant App as Rakna mobile app
    participant API as Backend and reservation service
    participant Gate as Entry or exit camera
    participant Edge as Raspberry Pi inference
    participant Garage as Garage camera and tracker

    Driver->>App: Reserve a parking space
    App->>API: Request reservation
    API->>API: Check capacity and allocate a free space
    API-->>App: Reservation confirmation
    Gate->>Edge: Send captured vehicle image
    Edge->>Edge: Detect plate and read characters
    Edge->>API: Publish normalized plate event over MQTT
    API->>API: Match plate to reservation and authorize entry
    Garage->>Edge: Observe vehicles in the garage
    Edge->>Edge: Detect tracks and map them to parking regions
    Edge->>API: Publish slot and tracking events
    API->>API: Maintain session and elapsed parking time
    Gate->>Edge: Read plate at exit
    Edge->>API: Publish exit event
    API->>API: Close session and release space
```

## Repository structure

| Directory | Responsibility | Main technologies |
| --- | --- | --- |
| `frontend/` | Customer and administration mobile app | Expo, React Native, TypeScript, Firebase, Socket.IO |
| `backend/` | Reservations, users, sessions, payments, devices, and event processing | Node.js, Express, TypeScript, Prisma, Redis/BullMQ, MongoDB, MQTT |
| `ml/` | Raspberry Pi gate recognition, garage tracking, and edge event publishing | Python, YOLO/TFLite, OpenCV, SORT, Flask, MQTT |
| `docs/` | Architecture, edge pipeline, setup notes, and evaluation caveats | Markdown |

Read the [ML pipeline guide](docs/ML_PIPELINE.md) for the model stages, plate-to-track association, occupancy logic, and event flow. Component setup notes are in the READMEs under each directory.

## Architecture

1. **Reservation:** the mobile app asks the backend for a space; the reservation service checks availability and assigns one.
2. **Gate recognition:** the Raspberry Pi receives a gate image, runs plate localization and character recognition, normalizes the plate, and publishes an event.
3. **Access decision:** the backend associates the plate with an active reservation and sends the gate decision through MQTT.
4. **Garage tracking:** the garage camera runs a vehicle detector and SORT tracker. Gate plate events are associated with tracks as they cross the configured entry line; parking-space polygons are represented by a mask image.
5. **Session lifecycle:** slot events update occupancy and the backend session; an exit plate event ends the session and releases the assigned space.

## Local development

The system depends on external services and physical hardware. Each component requires its own configuration before it can run.

1. Configure the backend using `backend/.env.example`. The API uses a database, Redis, Firebase Admin, and AWS IoT MQTT certificates.
2. Configure the mobile app using `frontend/.env.example`. Set a Firebase web configuration, Google OAuth web client ID, Google Maps API key, Stripe publishable key, and backend base URL. Native builds need Firebase/Google configuration provisioned for your own app identifiers.
3. Configure the Raspberry Pi service using `ml/.env.example`. Provision AWS IoT and Cloudinary credentials outside the repository and point the environment variables to them.
4. Install each component's dependencies, then start its documented service from the corresponding directory. See [backend setup](backend/README.md), [frontend setup](frontend/README.md), and [ML setup](ml/README.md).

The three TFLite inference models used by the edge pipeline are included under `ml/models/` and `ml/src/models/`. Training datasets, runtime databases, captured images, videos, logs, service-account files, and IoT credentials are not part of this repository.

## Security and configuration

- Never commit `.env` files, private keys, certificates, service-account JSON, Stripe secret keys, Cloudinary secrets, local databases, or uploaded plate images.
- Use the `.env.example` files as templates and provision credentials through local environment variables or a secrets manager.
- Replace any provider credentials that were distributed with earlier source copies before connecting a public deployment.
- Firebase client configuration and Stripe publishable keys belong in the frontend environment; server secrets belong only in backend or device environments.

## Evaluation notes

Metrics in the project materials are reported project results. The available source does not contain a complete evaluation dataset, train/test split manifest, or a single end-to-end benchmark script. For reliable comparison, document the dataset version, camera conditions, per-stage metrics, exact-plate accuracy, false accepts/rejects, and Raspberry Pi latency.

## Acknowledgment

Rakna was developed as a team graduation project. This repository consolidates the Raspberry Pi ML service, frontend, and backend into one reviewable project layout.
