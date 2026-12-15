import * as Haptics from "expo-haptics";
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import Toast from "react-native-toast-message";
import { io, Socket } from "socket.io-client";
import { useUser } from "./useUsers";

import {
  CANCELED_RESERVATION_EMITTER_MESSAGE,
  DEBT_CLEARED,
  DECISION_GATE_ENTRY_EMIT,
  HANDLE_GATE_EXIT_EMIT,
  HANDLE_HAS_DONE_VIOLATION,
  HANDLE_SLOT_ENTER_EMIT,
  HANDLE_SLOT_EXIT_EMIT,
  HANDLE_SLOT_HAS_BEEN_OVERTAKEN,
  NEW_MANUAL_ENTRY_REQUEST,
  BACKEND_URL,
  PAYMENT_FAILED_AND_BLACKLISTED,
  SESSION_SLOT_NOT_OCCUPIED_BEFORE_TOLERANCETIME,
  SLOT_STATUS_CHANGED_MESSAGE,
  USER_DATA_UPDATED
} from "@/constants/constants";
import { ParkingSession } from "@/constants/types";
import { handleCancel } from "@/onSocketEventsHandlers/onCancelHandler";
import { handleSlotStatusChange } from "@/onSocketEventsHandlers/onSlotStatusChangeHandler";
import { addNotificationToCache } from "@/services/addtoSessionNotifications";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";

const SocketContext = createContext<Socket | null>(null);

export const SocketProvider = ({ children }: { children: React.ReactNode }) => {
  const queryClient = useQueryClient();
  const [socket, setSocket] = useState<Socket | null>(null);

  const watchdogTimers = useRef<{
    [deviceId: string]: ReturnType<typeof setTimeout>;
  }>({});
  const router = useRouter();

  const { data: user, isLoading } = useUser();

  useEffect(() => {
    if (isLoading || !user) return; // 🚨 استنى لحد ما اليوزر يتحمل
    const mySocket = io(BACKEND_URL, {
      auth: {
        role: user?.role,
        userId: user?.id,
        plateNumber: user?.Vehicles?.[0]?.plate,
      },
      autoConnect: true,
    });

    setSocket(mySocket);

    mySocket.on("connect", () => {
      console.log("📱 Mobile connected to socket:", mySocket.id);
    });

    mySocket.on("disconnect", (reason) => {
      console.log("📱 Mobile disconnected:", reason);
    });

    mySocket.io.on("reconnect", (attempt) => {
      console.log(
        `🔄 [Socket] Reconnected successfully after ${attempt} attempts. Syncing data...`,
      );

      queryClient.invalidateQueries({ queryKey: ["userReservations"] });
      queryClient.invalidateQueries({ queryKey: ["userSessions"] });
      queryClient.invalidateQueries({ queryKey: ["Slots"] });
      queryClient.invalidateQueries({ queryKey: ["exitGateState"] });

      Toast.show({
        type: "success",
        text1: "Connection Restored",
        text2: "Your session data has been synced.",
        visibilityTime: 3000,
      });
      addNotificationToCache(queryClient, {
        title: "Connection Restored",
        message: "Your session data has been synced.",
        type: "success",
      });
    });

    mySocket.on(
      NEW_MANUAL_ENTRY_REQUEST,
      (data: {
        alertId: string;
        plate: string;
        gate: string;
        message: string;
        timestamp: Date;
      }) => {
        console.log("🚨 [SOCKET EVENT] : New SOC Manual Entry Request", data);

        // 1. نطلع Toast للأدمن عشان ياخد باله فوراً
        Toast.show({
          type: "info",
          text1: "⚠️ Urgent Entry Request",
          text2: `Car ${data.plate} is waiting at ${data.gate}.`,
          visibilityTime: 6000,
        });

        // 2. نعمل Invalidate لـ Query الـ Alerts عشان الشاشة تجيب الـ Alert الجديد من غير ريفريش
        // افترضت إن الـ queryKey بتاعك اسمه adminAlerts، غيره حسب الكود بتاعك
        queryClient.invalidateQueries({ queryKey: ["adminAlerts"] });
      },
    );

    mySocket.on(
      DECISION_GATE_ENTRY_EMIT,
      (data: {
        status: string;
        decision: string;
        message: string;
        slotName: string | null;
      }) => {
        console.log("🚪 [SOCKET EVENT] : Gate Entry Decision Received", data);

        const isAllowed = data.decision === "ALLOW_ENTRY";

        Haptics.notificationAsync(
          isAllowed
            ? Haptics.NotificationFeedbackType.Success
            : Haptics.NotificationFeedbackType.Error,
        );

        Toast.show({
          type: isAllowed ? "success" : "error",
          text1: isAllowed ? "Gate Opened! 🚧" : "Access Denied ❌",
          text2: data.message,
          visibilityTime: 6000,
        });

        addNotificationToCache(queryClient, {
          title: isAllowed ? "Gate Opened" : "Access Denied",
          message: data.message,
          type: isAllowed ? "success" : "error",
        });

        // لو الدخول اتوافق عليه، لازم نحدث الـ Sessions والـ Slots في الفرونت
        if (isAllowed) {
          queryClient.invalidateQueries({ queryKey: ["userSessions"] });
          queryClient.invalidateQueries({ queryKey: ["Slots"] });
        }
      },
    );

    mySocket.on(CANCELED_RESERVATION_EMITTER_MESSAGE, async (data) => {
      console.log("🔥 NEW PRIVATE ALERT:", data.title);
      await handleCancel(data, queryClient);
      await queryClient.invalidateQueries({ queryKey: ["userReservations"] });
    });

    mySocket.on(SLOT_STATUS_CHANGED_MESSAGE, (data) => {
      console.log("[SOCKET EVENT] : Slot status changed");
      handleSlotStatusChange(data, queryClient);
    });

    mySocket.on(
      HANDLE_SLOT_ENTER_EMIT,
      (data: { type: string; message: string }) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        queryClient.invalidateQueries({ queryKey: ["Slots"] });
        queryClient.invalidateQueries({ queryKey: ["userSessions"] });
        Toast.show({
          type: "success",
          text1: "You have parked to the right slot!",
          text2: data.message || "Your car is safe now",
        });
        addNotificationToCache(queryClient, {
          title: "You have parked to the right slot!",
          message: data.message || "Your car is safe now",
          type: "success",
        });
      },
    );

    mySocket.on(
      HANDLE_SLOT_EXIT_EMIT,
      (data: { type: string; message: string; conflictStatus: boolean }) => {
        console.log("[SOCKET EVENT] : Slot status changed someone is exiting");
        Toast.show({
          type: "info",
          text1: data.type || "Slot Exited",
          text2:
            data.message ||
            "Your session is completed. Please proceed to the exit gate.",
        });
        addNotificationToCache(queryClient, {
          title: data.type || "Slot Exited",
          message:
            data.message ||
            "Your session is completed. Please proceed to the exit gate.",
          type: "info",
        });
        // 2. تحديث الكاش عشان الـ UI يتغير فوراً
        queryClient.invalidateQueries({ queryKey: ["userSessions"] });
        queryClient.invalidateQueries({ queryKey: ["Slots"] }); // لو محتاجين
      },
    );

    mySocket.on(
      SESSION_SLOT_NOT_OCCUPIED_BEFORE_TOLERANCETIME,
      (data: { type: string; message: string }) => {
        queryClient.invalidateQueries({ queryKey: ["Slots"] });
        queryClient.invalidateQueries({ queryKey: ["userSessions"] });

        Toast.show({
          type: "error",
          text1: "Your session has been canceled",
          text2: data.message || "Your session is cancelled",
        });
        addNotificationToCache(queryClient, {
          title: "Your session has been canceled",
          message: data.message || "Your session is cancelled",
          type: "error",
        });
      },
    );

    mySocket.on(
      HANDLE_SLOT_HAS_BEEN_OVERTAKEN,
      (data: {
        type: string;
        message: string;
        title: string;
        newSlotId: string;
        sessionId: number;
      }) => {
        console.log("[SOCKET EVENT] : Slot has been overtaken");

        queryClient.setQueryData<ParkingSession>(
          ["userSessions"],
          (oldSessionCache) => {
            if (!oldSessionCache) {
              console.log("no sessions in the cahce ");
              return;
            }

            if (oldSessionCache.id === data.sessionId) {
              return {
                ...oldSessionCache,
                slotId: data.newSlotId,
              };
            }
            return oldSessionCache;
          },
        );
        console.log("session from the socket is ", data.sessionId);

        queryClient.setQueryData(["isVictim", data.sessionId], true);

        queryClient.invalidateQueries({ queryKey: ["Slots"] });

        Toast.show({
          type: "info",
          text1: data.title,
          text2:
            data.message ||
            `Your Slot has been overtaken by some violator we appologize for that please move to the new assigned Slot ${data.newSlotId}`,
        });
        addNotificationToCache(queryClient, {
          title: data.title,
          message:
            data.message ||
            `Your Slot has been overtaken by some violator we appologize for that please move to the new assigned Slot ${data.newSlotId}`,
          type: "warning", // خليتها warning عشان تكون مميزة في الـ UI
        });

        queryClient.invalidateQueries({ queryKey: ["userSessions"] });
      },
    );

    mySocket.on(
      HANDLE_HAS_DONE_VIOLATION,
      (data: {
        type: string;
        message: string;
        title: string;
        sessionId: number;
        newSlotId: string;
      }) => {
        queryClient.invalidateQueries({ queryKey: ["Slots"] });

        queryClient.setQueryData<ParkingSession>(
          ["userSessions"],
          (oldSessionCache) => {
            if (!oldSessionCache) {
              console.log("no sessions in the cahce ");
              return;
            }
            if (oldSessionCache.id === data.sessionId) {
              return {
                ...oldSessionCache,
                involvedInConflict: true,
                slotId: data.newSlotId,
              };
            }
            return oldSessionCache;
          },
        );

        Toast.show({
          type: "error",
          text1: data.title,
          text2:
            data.message ||
            "You have occupied the wrong slot, please LEAVE IT NOW!",
        });

        addNotificationToCache(queryClient, {
          title: data.title,
          message:
            data.message ||
            "You have occupied the wrong slot, please LEAVE IT NOW!",
          type: "error",
        });

        queryClient.invalidateQueries({ queryKey: ["userSessions"] });
      },
    );

    mySocket.on(
      PAYMENT_FAILED_AND_BLACKLISTED,
      (data: {
        message: string;
        amount: number;
        checkoutUrl: string;
        sessionId: number;
      }) => {
        console.log(
          "⚠️ [SOCKET EVENT] : Payment failed, user blacklisted",
          data,
        );

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);

        queryClient.invalidateQueries({ queryKey: ["paymentHistory"] });

        Toast.show({
          type: "error",
          text1: `Payment Failed (${data.amount} EGP)`,
          text2:
            data.message || "Please complete your payment to clear your debt.",
          visibilityTime: 7000, // وقت أطول للقراءة لأنها خطوة حرجة
          onPress: () => {
            // إذا ضغط المستخدم على الـ Toast يفتح له رابط الدفع فوراً
            if (data.checkoutUrl) {
              router.push(data.checkoutUrl as any);
            }
          },
        });
        addNotificationToCache(queryClient, {
          title: `Payment Failed (${data.amount} EGP)`,
          message:
            data.message || "Please complete your payment to clear your debt.",
          type: "error",
        });
      },
    );

    mySocket.on(
      HANDLE_GATE_EXIT_EMIT,
      (data: { decision: string; reason: string; message: string }) => {
        Toast.show({
          type: data.decision === "ALLOW_EXIT" ? "success" : "error",
          text1:
            data.decision === "ALLOW_EXIT" ? "Gate Opened" : "Access Denied",
          text2: data.message,
          visibilityTime: 5000,
        });

        addNotificationToCache(queryClient, {
          title:
            data.decision === "ALLOW_EXIT" ? "Gate Opened" : "Access Denied",
          message: data.message,
          type: data.decision === "ALLOW_EXIT" ? "success" : "error",
        });

        queryClient.setQueryData(["exitGateState"], {
          decision: data.decision,
          reason: data.reason,
          message: data.message,
          timestamp: Date.now(),
        });
        queryClient.invalidateQueries({ queryKey: ["userSessions"] });
      },
    );

    mySocket.on(DEBT_CLEARED, (data: { message: string }) => {
      console.log("🔥 SOCKET RECEIVED DEBT_CLEARED EVENT!", data);

      Toast.show({
        type: "success",
        text1: "Debt cleared!",
        text2: data.message,
        visibilityTime: 5000,
      });
      addNotificationToCache(queryClient, {
        title: "Debt cleared!",
        message: data.message,
        type: "success",
      });
    });
    /* -------------------------------------------------- */
    /*  🆕 User data updated by admin                      */
    /*  (role change, debt status, notification settings)  */
    /* -------------------------------------------------- */
    mySocket.on(
      USER_DATA_UPDATED,
      (data: { message: string; updatedFields: string[] }) => {
        console.log(
          "[SOCKET EVENT] : User data updated by admin",
          data.updatedFields,
        );

        // Refetch user data silently so the app reflects the new state
        queryClient.invalidateQueries({ queryKey: ["user"] });
        queryClient.invalidateQueries({ queryKey: ["userSessions"] });

        Toast.show({
          type: "info",
          text1: "Account Updated",
          text2: data.message || "Your account information has been updated.",
          visibilityTime: 4000,
        });
        addNotificationToCache(queryClient, {
          title: "Account Updated",
          message: data.message || "Your account information has been updated.",
          type: "info",
        });
      },
    );
    // mySocket.on(
    //   PI_STATUS_UPDATED,
    //   (data: {
    //     type: string;
    //     deviceId: string; // تأكدنا أن الـ Worker بيبعتها دلوقتي
    //     cpuTemp: number | null; // موحدة camelCase
    //     cpuUsage: number; // موحدة camelCase
    //     ramUsed: number; // موحدة camelCase
    //     diskUsed: number; // موحدة camelCase
    //   }) => {
    //     console.log("[SOCKET EVENT] : Raspberry Pi status update", data);

    //     if (data.type === "pi_status") {
    //       // تعديل الكاش مباشرة بما يطابق الـ Array الصافي
    //       queryClient.setQueryData<Device[]>(["adminDevices"], (oldData) => {
    //         // لو مفيش داتا في الكاش أصلاً (مثلاً الصفحة ملودتش قبل كده)، ميعملش حاجة
    //         if (!oldData) return oldData;

    //         // تعديل المصفوفة وإرجاع مصفوفة جديدة تماماً بنفس الهيكل
    //         return oldData.map((device) => {
    //           if (device.deviceId === data.deviceId) {
    //             return {
    //               ...device,
    //               status: "online",
    //               lastSeen: new Date().toISOString(),
    //               cpuTemp: data.cpuTemp,
    //               cpuUsage: data.cpuUsage,
    //               ramUsed: data.ramUsed,
    //               diskUsed: data.diskUsed,
    //             };
    //           }
    //           return device;
    //         });
    //       });
    //       if (watchdogTimers.current[data.deviceId]) {
    //         clearTimeout(watchdogTimers.current[data.deviceId]);
    //       }
    //       console.log(
    //         `✅ Raspberry Pi (${data.deviceId}) is ONLINE. Watchdog timer reset.`,
    //       );

    //       watchdogTimers.current[data.deviceId] = setTimeout(() => {
    //         console.warn(
    //           `🚨 [ALERT] Raspberry Pi (${data.deviceId}) is OFFLINE!`,
    //         );

    //         Alert.alert(
    //           "Raspberry Pi Offline",
    //           `The Raspberry Pi with ID ${data.deviceId} has not sent any status updates for 90 seconds. It may be offline or disconnected.`,
    //           [{ text: "OK" }],
    //         );

    //         queryClient.setQueryData<Device[]>(["adminDevices"], (oldData) => {
    //           if (!oldData) return oldData;
    //           return oldData.map((device) => {
    //             if (device.deviceId === data.deviceId) {
    //               return { ...device, status: "offline" };
    //             }
    //             return device;
    //           });
    //         });
    //       }, 20000); // 90 ثانية
    //     }
    //   },
    // );

    return () => {
      mySocket.disconnect();
      mySocket.off();
      Object.values(watchdogTimers.current).forEach((timer) =>
        clearTimeout(timer),
      );
    };
  }, [queryClient, router, user?.Vehicles, user?.id]);

  return (
    <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
  );
};

export const useSocket = () => {
  const socket = useContext(SocketContext);
  if (!socket) {
    console.warn("Socket is not initialized yet");
  }
  return socket;
};
