import {
  HANDLE_GET_VIDEO,
  NEW_MANUAL_ENTRY_REQUEST,
  BACKEND_URL,
  PAYMENT_CASH_REQUIRED,
  PI_STATUS_UPDATED,
  SLOT_STATUS_CHANGED_MESSAGE,
  USER_DATA_UPDATED,
} from "@/constants/constants";
import { Device } from "@/lib/_useAdminApi";
import { useQueryClient } from "@tanstack/react-query";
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

interface AdminSocketContextType {
  socket: Socket | null;
  videoUrl: string | null;
  setVideoUrl: React.Dispatch<React.SetStateAction<string | null>>;
}
const AdminSocketContext = createContext<AdminSocketContextType>({
  socket: null,
  videoUrl: null,
  setVideoUrl: () => {},
});

export const AdminSocketProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const queryClient = useQueryClient();
  const [socket, setSocket] = useState<Socket | null>(null);
  const { data: user, isLoading } = useUser();
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  const watchdogTimers = useRef<{
    [deviceId: string]: ReturnType<typeof setTimeout>;
  }>({});

  // 👇 جديد: لتتبع آخر حالة معروفة لكل جهاز، عشان نعرف نفرق بين
  // "تحديث عادي" و"تغيير حالة فعلي" (online <-> offline) ونعرض toast بس عند التغيير
  const deviceStatus = useRef<{ [deviceId: string]: "online" | "offline" }>({});

  useEffect(() => {
    if (isLoading || !user || user.role !== "ADMIN") return;

    const mySocket = io(BACKEND_URL, {
      auth: {
        role: user.role,
        userId: user.id,
      },
    });

    setSocket(mySocket);

    mySocket.on("connect", () => {
      console.log("🖥️ [ADMIN WEB] Connected to socket:", mySocket.id);
    });

    // 🎬 استقبال فيديو البوابة من الـ Raspberry Pi عبر الباك إند
    mySocket.on(HANDLE_GET_VIDEO, (data: { videoUrl?: string }) => {
      console.log(
        " [[[DONE]]] [ADMIN CONTEXT] Socket received video data:",
        data,
      );
      if (data.videoUrl) {
        setVideoUrl(data.videoUrl);
      }
    });

    mySocket.on("disconnect", (reason) => {
      console.log("🖥️ [ADMIN WEB] Disconnected:", reason);
    });

    // ✅ طلبات الدخول اليدوي - مهم جدًا، إشعار فوري للأدمن
    mySocket.on(NEW_MANUAL_ENTRY_REQUEST, (data) => {
      console.log("🚨 [ADMIN] New Manual Entry Request", data);
      queryClient.invalidateQueries({ queryKey: ["adminAlerts"] });

      Toast.show({
        type: "info",
        text1: "New manual entry request",
        text2: data?.message || "A new request needs your attention",
      });
    });

    // ✅ تغيير حالة السلوتس (بدون toast — معدل تحديث عالي)
    mySocket.on(SLOT_STATUS_CHANGED_MESSAGE, (data) => {
      console.log("🅿️ [ADMIN] Slot Status Changed", data);
      queryClient.invalidateQueries({ queryKey: ["Slots"] });
    });

    // ✅ تحديث بيانات اليوزر (بدون toast — معدل تحديث عالي)
    mySocket.on(USER_DATA_UPDATED, (data) => {
      console.log("👤 [ADMIN] User Data Updated", data);
      queryClient.invalidateQueries({ queryKey: ["users"] });
    });

    mySocket.on(
      PAYMENT_CASH_REQUIRED,
      (data: { message: string; amount: number; sessionId: string }) => {
        console.log("💵 [ADMIN] Cash Payment Required", data);

        queryClient.invalidateQueries({ queryKey: ["adminAlerts"] });

        Toast.show({
          type: "error", // أعلى درجة وضوح، لأنها حالة critical
          text1: "🚨 Cash payment required",
          text2: `${data.message} (${data.amount} EGP)`,
          autoHide: false, // ✅ يفضل ظاهر لحد ما الأدمن يقفله بنفسه — حالة حرجة
        });
      },
    );

    // ✅ حالة الـ Raspberry Pi
    mySocket.on(PI_STATUS_UPDATED, (data) => {
      console.log("🖥️ [ADMIN] Pi Status Updated", data);

      if (data.type !== "pi_status") return;

      const wasOffline = deviceStatus.current[data.deviceId] === "offline";
      deviceStatus.current[data.deviceId] = "online";

      // toast بس لو كان offline ورجع online (يعني فيه reconnect فعلي)
      if (wasOffline) {
        Toast.show({
          type: "success",
          text1: `Device ${data.deviceId} is back online`,
        });
      }

      queryClient.setQueryData<Device[]>(["adminDevices"], (oldData) => {
        if (!oldData) return oldData;
        return oldData.map((device) =>
          device.deviceId === data.deviceId
            ? {
                ...device,
                status: "online",
                lastSeen: new Date().toISOString(),
                cpuTemp: data.cpuTemp,
                cpuUsage: data.cpuUsage,
                ramUsed: data.ramUsed,
                diskUsed: data.diskUsed,
              }
            : device,
        );
      });

      // Watchdog timer
      if (watchdogTimers.current[data.deviceId]) {
        clearTimeout(watchdogTimers.current[data.deviceId]);
      }

      watchdogTimers.current[data.deviceId] = setTimeout(() => {
        console.warn(`🚨 [ADMIN] Raspberry Pi (${data.deviceId}) is OFFLINE!`);

        deviceStatus.current[data.deviceId] = "offline";

        // ✅ استبدلنا window.alert بـ Toast (غير blocking وأنظف للأدمن)
        Toast.show({
          type: "error",
          text1: `Device ${data.deviceId} offline`,
          text2: "No updates received for 60 seconds",
        });

        queryClient.setQueryData<Device[]>(["adminDevices"], (oldData) => {
          if (!oldData) return oldData;
          return oldData.map((device) =>
            device.deviceId === data.deviceId
              ? { ...device, status: "offline" }
              : device,
          );
        });
      }, 60000);
    });

    return () => {
      mySocket.disconnect();
      mySocket.off();
      Object.values(watchdogTimers.current).forEach(clearTimeout);
    };
  }, [user?.id, user?.role, isLoading]);

  return (
    <AdminSocketContext.Provider value={{ socket, videoUrl, setVideoUrl }}>
      {children}
    </AdminSocketContext.Provider>
  );
};

export const useAdminSocket = () => useContext(AdminSocketContext);
