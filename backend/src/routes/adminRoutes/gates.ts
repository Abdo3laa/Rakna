import { Router, type Request, type Response } from "express";
import { HANDLE_GATE_ENTER_EMIT, HANDLE_GATE_EXIT_EMIT, HANDLE_GET_VIDEO } from "../../constants/constants.js";
import { getMQTTClient } from "../../db&init/mqtt.js";
import { getSocketServer } from "../../db&init/socket.js";
import { prisma } from "../prsimaForRouters.js";

 const router = Router();

/* ---------------- GET ALL GATES ---------------- */
router.get("/", async (req: Request, res: Response) => {
  try {
    const gates = await prisma.gate.findMany({ orderBy: { createdAt: "asc" } });
    res.status(200).json({ success: true, data: gates });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

/* ---------------- UPDATE GATE ---------------- */
router.patch("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, type, status } = req.body;

  if(!id) {
    return res.status(400).json({ error: "Gate ID is required in the URL." });
  }
  try {
    const gate = await prisma.gate.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(type && { type }),
        ...(status && { status }),
      },
    });

    // لو الـ status اتغير — ابعت MQTT command للـ hardware
    if (status) {
      const mqttClient = getMQTTClient();
      const command = status === "OPEN" ? "OPEN" : "CLOSE";
      mqttClient.publish(
        `garage/gate/admin/command/${command}`,
        JSON.stringify({ command, reason: "ADMIN_UPDATE", timestamp: new Date().toISOString() }),
        { qos: 1 }
      );
    }

    res.status(200).json({ success: true, data: gate });
  } catch (error: any) {
    if (error.code === "P2025") {
      res.status(404).json({ error: "Gate not found" });
      return;
    }
    res.status(500).json({ error: error.message });
  }
});

/* ---------------- FORCE GATE COMMAND ---------------- */
router.post("/force-command", async (req: Request, res: Response) => {
  const mqttClient = getMQTTClient();
  const { command, userId, gateId, type } = req.body;

  if (!command || typeof command !== "string" || !gateId || !type) {
    return res.status(400).json({
      error: "command, gateId, and type are required."
    });
  }

  const allowedCommands = ["OPEN", "CLOSE"];
  const allowedTypes = ["enter", "exit"];


  if (!allowedCommands.includes(command.toUpperCase())) {
    return res.status(400).json({
      error: `Invalid command. Must be one of: ${allowedCommands.join(", ")}`,
    });
  }


  if (!allowedTypes.includes(type)) {
    return res.status(400).json({
      error: `Invalid type. Must be one of: ${allowedTypes.join(", ")}`,
    });
  }

  const topic = type === "enter"
    ? "garage/gate/entry/request"
    : "garage/gate/exit/request";

  await prisma.gate.update({
    where: { id: gateId },
    data: {
      status: command === "OPEN" ? "OPEN" : "CLOSED"
    },
  });


  try {
    mqttClient.publish(
      topic,
      JSON.stringify({
        command: command.toUpperCase(),
        gate: gateId,
        reason: "ADMIN_OVERRIDE",
        timestamp: new Date().toISOString()
      }),
      { qos: 1 }
    );


    if (userId && typeof userId === "string") {
      try {
        const io = getSocketServer();
        const emitEvent = type === "enter" ? HANDLE_GATE_ENTER_EMIT : HANDLE_GATE_EXIT_EMIT;

        io.to(`user_${userId}`).emit(emitEvent, {
          decision: command.toUpperCase() === "OPEN" ? "ALLOW_EXIT" : "DENY_EXIT",
          reason: "ADMIN_OVERRIDE",
          message: `Gate ${command.toUpperCase()} command issued by admin.`,
        });
      } catch (socketError: any) {
        console.error("Socket emit failed:", socketError.message);
      }
    }

    res.status(200).json({ message: `Force ${command.toUpperCase()} command sent.` });
  } catch (error: any) {
    res.status(500).json({ error: "Internal server error" });
  }
});



/* ---------------- FORCE GATE COMMAND ---------------- */
router.post("/video", async (req: Request, res: Response) => {
  const mqttClient = getMQTTClient();
  
  // استقبال الـ 5 أرقام منفصلة من الـ Frontend لتسهيل التعامل عليه
  const { year, month, day, hour, minutes } = req.body;

  if (!year || !month || !day || !hour || !minutes) {
    return res.status(400).json({
      error: "year, month, day, hour and minutes are required."
    });
  }

  // تحويل كل رقم إلى نص والتأكد من أنه يتكون من خانتين (ما عدا السنة 4 خانات)
  const strYear    = year.toString();
  const strMonth   = month.toString().padStart(2, '0');
  const strDay     = day.toString().padStart(2, '0');
  const strHour    = hour.toString().padStart(2, '0');
  const strMinutes = minutes.toString().padStart(2, '0');


  const formatedTS = `${strYear}${strMonth}${strDay}_${strHour}${strMinutes}`;

  const topic = "garage/raspberry/command";

  try {
    mqttClient.publish(
      topic,
      JSON.stringify({
        action: "get_video",
        timestamp: formatedTS, 
      }),
      { qos: 1 }
    );

    const userId = req.user?.id;
    if (userId && typeof userId === "string") {
      try {
        const io = getSocketServer();

        io.to(`user_${userId}`).emit(HANDLE_GET_VIDEO, {
          message: `Requested video for timestamp ${formatedTS}`,
          type: "REQUEST_VIDEO",
        });
      } catch (socketError: any) {
        console.error("Socket emit failed:", socketError.message);
      }
    }

    res.status(200).json({ 
      message: `Video request sent successfully.`,
      formatedTS,
    });
  } catch (error: any) {
    res.status(500).json({ error: "Internal server error" });
  }
});




















export default router;