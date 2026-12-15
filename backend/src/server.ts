import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import cors from 'cors';
import "dotenv/config";
import type { Application } from "express";
import express from "express";
import { createServer } from "http";
import { config } from "./configs/index.js";
import { mongoConnect } from "./db&init/mongo.js";
import { connectMQTT } from "./db&init/mqtt.js";
import { connectRedis, getRedisClient } from "./db&init/redis.js";
import { createEmitters } from "./db&init/redisWorkerEmitterWithClient.js";
import { getSocketServer, initSocket } from "./db&init/socket.js";
import { gateQueue, paymentQueue, sessionLifecycleQueue, slotEventQueue, systemQueue } from "./queues/queues.js";
import mainRouter from "./routes/realRouters.js";
import webHookRouter from './webhooks/webHookRoute.js';
// import RateLimiter from 'express-rate-limit'

export const app: Application = express();
const httpServer = createServer(app);

// const limiter = RateLimiter({
//     windowMs: 15 * 60 * 1000, // 15 minutes
//     limit: 100, // Limit each IP to 100 requests per `window` (here, per 15 minutes).
//     legacyHeaders: false, // Disable the `X-RateLimit-*` headers.
//     message: { error: 'Too many requests' }

// })

app.use('/webhooks', webHookRouter)

app.use(cors())
// app.use(limiter)




//stripe webhooks must be before the express.json() 
// middleware to access the raw body for signature verification


app.use(express.json());

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath("/admin/queues");




await mongoConnect();
await connectMQTT();
await connectRedis(); // new Redis.Redis === 1 + get Method
await getRedisClient(); // the same client as above from the get Method
initSocket(httpServer) // redis.duplicate() new Redis.Redis === 2 + attach the adapter with the socket server
createEmitters(); // create Emitter with the same client as above from the get Method


createBullBoard({
    queues: [new BullMQAdapter(systemQueue),
    new BullMQAdapter(slotEventQueue),
    new BullMQAdapter(paymentQueue),
    new BullMQAdapter(gateQueue),
    new BullMQAdapter(sessionLifecycleQueue)


    ],
    serverAdapter,
});


app.use("/admin/queues", serverAdapter.getRouter());


app.use('/api', mainRouter);


app.get('/sayhi', (req, res) => {
    res.send('Hello from our parking system Api ^^');
})




httpServer.listen(config.port, () => {
    console.log(`Server running on port ${config.port} at http://localhost:${config.port}`);
    const socketIO = getSocketServer()
    if (socketIO) {
        console.log("✅ Socket.io Engine is attached and waiting for connections.");
    }
});

