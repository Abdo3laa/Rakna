import dotenv from "dotenv";
import fs from "node:fs";
import type { IClientOptions } from "mqtt";

dotenv.config();

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const jwtSecret = requiredEnv("JWT_SECRET");
if (Buffer.byteLength(jwtSecret, "utf8") < 32) {
  throw new Error("JWT_SECRET must contain at least 32 bytes.");
}

const mqttEndpoint = requiredEnv("AWS_MQTT_ENDPOINT");
const mqttKeyPath = requiredEnv("AWS_IOT_PRIVATE_KEY_PATH");
const mqttCertificatePath = requiredEnv("AWS_IOT_CERTIFICATE_PATH");
const mqttCaPath = requiredEnv("AWS_IOT_CA_CERT_PATH");

export const config = {
  port: Number(process.env.PORT) || 3000,
  mongoUri: process.env.MONGO_URL || "mongodb://localhost:27017/garage",
  mysql: {
    host: process.env.MYSQL_HOST || "localhost",
    user: process.env.MYSQL_USER || "root",
    password: process.env.MYSQL_PASSWORD || "",
    database: process.env.MYSQL_DB || "garage",
  },
  jwtSecret,
  redis: {
    host: process.env.REDIS_HOST || "localhost",
    port: Number(process.env.REDIS_PORT) || 6379,
  },
  mqttBroker: `mqtts://${mqttEndpoint}`,
  mqttOptions: <IClientOptions>{
    key: fs.readFileSync(mqttKeyPath),
    cert: fs.readFileSync(mqttCertificatePath),
    ca: fs.readFileSync(mqttCaPath),
    clientId: `BackendServer-${Math.random().toString(16).slice(2, 10)}`,
    clean: true,
    protocolId: "MQTT",
    reconnectPeriod: 5000,
    connectTimeout: 30000,
    rejectUnauthorized: true,
    keepalive: 60,
  },
};
