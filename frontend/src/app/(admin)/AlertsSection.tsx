import Colors from "@/constants/Colors";
import { IAlert } from "@/constants/types";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  BellRing,
  Camera,
  CameraOff,
  Check,
  CheckCircle,
  Clock,
  Eye,
  HelpCircle,
  ShieldAlert,
  Split,
  ToolCase,
  User,
  X,
  XCircle,
} from "lucide-react-native";

import InputFieldNaked from "@/components/ui/inputNaked";
import { useSocket } from "@/hooks/SocketContext";
import { useAdminSocket } from "@/hooks/SocketContextAdmin";
import { AxiosAPI } from "@/services/axiosApi";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Pressable,
  Text,
  View,
} from "react-native";
import {
  useAdminAlerts,
  useApproveEntry,
  useRejectEntry,
  useResolveAlert,
} from "../../lib/_useAdminApi";

// Mapping Icons to Alert Types
const AlertIcons: Record<string, React.ElementType> = {
  violation: ShieldAlert,
  overtime: Clock,
  maintenance_needed: ToolCase,
  camera_offline: CameraOff,
  suspicious_activity: Eye,
  slot_conflict: Split,
  no_show: User,
  payment_help_request: HelpCircle,
};

export default function AlertsSection() {
  const { data: alerts, isLoading } = useAdminAlerts();
  const [selected, setSelected] = useState<"total" | "pending" | "resolved">(
    "total",
  );

  const resolveAlert = useResolveAlert();
  const approveEntry = useApproveEntry();
  const rejectEntry = useRejectEntry();

  const sorted = [...(alerts ?? [])].sort((a, b) => {
    const aRes = a.status === "resolved" ? 1 : 0;
    const bRes = b.status === "resolved" ? 1 : 0;
    return aRes - bRes;
  });
  const resolvedLength =
    alerts?.filter((it) => it.status === "resolved").length ?? 0;
  const unresolvedLength =
    alerts?.filter((it) => it.status === "pending").length ?? 0;

  const filteredData = useMemo(() => {
    if (selected === "total") return sorted; // use sorted so order is preserved
    return sorted.filter((it) => it.status === selected); // keys already match: "pending" / "resolved"
  }, [selected, sorted]);

  const filters = [
    {
      key: "total",
      label: `${sorted.length} total`,
      bg: "bg-white/10",
      border: "border-white/10",
      text: "text-main-50",
    },
    {
      key: "pending",
      label: `${unresolvedLength} open`,
      bg: "bg-danger-700/20",
      border: "border-danger-700/30",
      text: "text-danger-100",
    },
    {
      key: "resolved",
      label: `${resolvedLength} resolved`,
      bg: "bg-main-900/20",
      border: "border-main-900/30",
      text: "text-main-50",
    },
  ] as const;

  const SeverityColorsText: Record<string, string> = {
    CRITICAL: "#FF453A",
    HIGH: "#E7872E",
    MEDIUM: "#FFD60A",
    LOW: "#30D958",
  };

  const currentZone = new Date();
  const [year, setYear] = useState(currentZone.getFullYear().toString());
  const [month, setMonth] = useState((currentZone.getMonth() + 1).toString());
  const [day, setDay] = useState(currentZone.getDate().toString());
  const [hour, setHour] = useState(currentZone.getHours().toString());
  const [minutes, setMinutes] = useState(currentZone.getMinutes().toString());
  const [videoLoading, setVideoLoading] = useState(false);

  const { videoUrl, setVideoUrl } = useAdminSocket();
  const socket = useSocket();

  const player = useVideoPlayer(videoUrl ?? "", (playerInstance) => {
    playerInstance.loop = false;
    if (videoUrl) {
      playerInstance.play();
    }
  });

  const handleRequestVideo = async () => {
    if (!year || !month || !day || !hour || !minutes) {
      Alert.alert("تنبيه", "يرجى ملء جميع حقول التاريخ والوقت.");
      return;
    }

    setVideoLoading(true);
    try {
      // تعديل الـ URL حسب السيرفر عندك
      await AxiosAPI.post(`admin/gates/video`, {
        year: parseInt(year),
        month: parseInt(month),
        day: parseInt(day),
        hour: parseInt(hour),
        minutes: parseInt(minutes),
      });
      Alert.alert("نجاح", "تم إرسال طلب الفيديو للبوابة بنجاح.");
    } catch (error: any) {
      Alert.alert(
        "خطأ",
        error.response?.data?.error || "فشل في الاتصال بالسيرفر",
      );
    } finally {
      setVideoLoading(false);
    }
  };

  // 🔄 2. مراقبة تغير الـ Url وعمل Replace بذكاء في النيتف لاير
  useEffect(() => {
    if (videoUrl && player) {
      player.replace(videoUrl);
      player.play();
    }
  }, [videoUrl, player]);

  console.log("Rendering AlertsSection with videoUrl:", videoUrl);
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#0a0a0a",
        paddingHorizontal: 16,
        paddingTop: 16,
      }}
    >
      {/* ---------------- 🎬 MODERN EXPO-VIDEO PLAYER BOX ---------------- */}
      {videoUrl && (
        <View className="rounded-[24px] bg-black p-2 mb-4 border border-main-900/30 overflow-hidden">
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              paddingHorizontal: 8,
              paddingBottom: 6,
            }}
          >
            <Text className="text-main-50 text-xs font-titillium_bold">
              Gate Video Playback
            </Text>
            <Pressable
              onPress={() => {
                player.pause();
                setVideoUrl(null);
              }}
            >
              <XCircle size={18} color="#FF453A" />
            </Pressable>
          </View>

          <VideoView
            player={player}
            allowsFullscreen
            allowsPictureInPicture
            style={{
              width: "100%",
              height: Dimensions.get("window").width * 0.56, // أبعاد 16:9 السينمائية
              borderRadius: 16,
            }}
          />
        </View>
      )}

      <View className="rounded-[28px] bg-garage-950 px-4 py-4 mb-4 border border-garage-800">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1">
            <Text className="text-main-50 text-2xl font-titillium_bold">
              Alerts
            </Text>
            <Text className="text-garage-300 text-xs font-titillium mt-0.5">
              Triage incidents by severity and resolve the urgent ones first.
            </Text>
          </View>
          <View className="w-11 h-11 rounded-2xl bg-main-900 items-center justify-center border border-main-700">
            <BellRing size={20} color={Colors.garage[950]} />
          </View>
        </View>

        <View className="rounded-[24px] bg-garage-950 p-4 mb-4 border border-garage-800">
          <Text className="text-main-50 text-base font-titillium_bold mb-3">
            Request Gate Video Archive
          </Text>

          {/* صف الـ Inputs المقسمة */}
          <View style={{ flexDirection: "row", gap: 6, marginBottom: 12 }}>
            {/* السنة */}
            <View style={{ flex: 1.5 }}>
              <Text style={{ color: "#777", fontSize: 10, marginBottom: 4 }}>
                Year
              </Text>
              <InputFieldNaked
                value={year}
                onChangeText={setYear}
                keyboardType="number-pad"
                maxLength={4}
                placeholder="2026"
                placeholderTextColor="#444"
                style={{
                  backgroundColor: "#111",
                  color: "#fff",
                  padding: 10,
                  borderRadius: 12,
                  textAlign: "center",
                  borderWidth: 1,
                  borderColor: "#222",
                }}
              />
            </View>

            {/* الشهر */}
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#777", fontSize: 10, marginBottom: 4 }}>
                MM
              </Text>
              <InputFieldNaked
                value={month}
                onChangeText={setMonth}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="06"
                placeholderTextColor="#444"
                style={{
                  backgroundColor: "#111",
                  color: "#fff",
                  padding: 10,
                  borderRadius: 12,
                  textAlign: "center",
                  borderWidth: 1,
                  borderColor: "#222",
                }}
              />
            </View>

            {/* اليوم */}
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#777", fontSize: 10, marginBottom: 4 }}>
                DD
              </Text>
              <InputFieldNaked
                value={day}
                onChangeText={setDay}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="18"
                placeholderTextColor="#444"
                style={{
                  backgroundColor: "#111",
                  color: "#fff",
                  padding: 10,
                  borderRadius: 12,
                  textAlign: "center",
                  borderWidth: 1,
                  borderColor: "#222",
                }}
              />
            </View>

            {/* الساعة */}
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#777", fontSize: 10, marginBottom: 4 }}>
                HH
              </Text>
              <InputFieldNaked
                value={hour}
                onChangeText={setHour}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="17"
                placeholderTextColor="#444"
                style={{
                  backgroundColor: "#111",
                  color: "#fff",
                  padding: 10,
                  borderRadius: 12,
                  textAlign: "center",
                  borderWidth: 1,
                  borderColor: "#222",
                }}
              />
            </View>

            {/* الدقيقة */}
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#777", fontSize: 10, marginBottom: 4 }}>
                Min
              </Text>
              <InputFieldNaked
                value={minutes}
                onChangeText={setMinutes}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="58"
                placeholderTextColor="#444"
                style={{
                  backgroundColor: "#111",
                  color: "#fff",
                  padding: 10,
                  borderRadius: 12,
                  textAlign: "center",
                  borderWidth: 1,
                  borderColor: "#222",
                }}
              />
            </View>
          </View>

          {/* زرار الإرسال الملون بالـ Orange المخصص للتطبيق */}
          <Pressable
            onPress={handleRequestVideo}
            disabled={videoLoading}
            style={({ pressed }) => ({
              backgroundColor: videoLoading ? "#555" : "#E7872E", // استخدام الـ High Orange من الـ Severity عندك ليناسب الهوية
              paddingVertical: 12,
              borderRadius: 14,
              alignItems: "center",
              flexDirection: "row",
              justifyContent: "center",
              gap: 8,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            {videoLoading ? (
              <ActivityIndicator size="small" color="#0a0a0a" />
            ) : (
              <>
                <Camera size={16} color="#0a0a0a" />
                <Text
                  style={{ color: "#0a0a0a", fontSize: 13, fontWeight: "bold" }}
                >
                  Send Video Request
                </Text>
              </>
            )}
          </Pressable>
        </View>

        <View className="flex-row flex-wrap gap-2 mt-4">
          {filters.map(({ key, label, bg, border, text }) => (
            <Pressable
              key={key}
              onPress={() => setSelected(key)}
              className={`px-3 py-1.5 rounded-full border ${
                selected === key
                  ? "bg-white/20 border-white/40" // active state
                  : `${bg} ${border}` // default state
              }`}
            >
              <Text
                className={`${text} text-[10px] font-titillium_bold uppercase tracking-[0.2em]`}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {isLoading ? (
        <ActivityIndicator color="#E7872E" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={filteredData}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ paddingBottom: 100 }}
          renderItem={({ item }: { item: IAlert }) => {
            const isResolved = item.status === "resolved";
            const textKey = item.severity.toUpperCase();

            const textColor = SeverityColorsText[textKey] || "#555";
            const IconComponent = AlertIcons[item.alert_type] || BellRing;
            const isManualEntry = item.details?.requestType === "MANUAL_ENTRY";
            return (
              <View
                style={{
                  backgroundColor: "#111",
                  borderWidth: 0.8,
                  borderColor: isResolved ? "#1e1e1e" : textColor + "50",
                  borderRadius: 20,
                  paddingHorizontal: 16,
                  paddingVertical: 14,
                  marginBottom: 10,
                  opacity: isResolved ? 0.5 : 1,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "flex-start",
                    gap: 14,
                  }}
                >
                  {/* Icon Box */}
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 14,
                      backgroundColor: isResolved ? "#000" : textColor + "15",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <IconComponent
                      size={22}
                      color={isResolved ? "#444" : textColor}
                    />
                  </View>

                  <View style={{ flex: 1 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <Text
                        style={{
                          color: isResolved ? "#666" : textColor,
                          fontSize: 11,
                          letterSpacing: 0.5,
                          textTransform: "uppercase",
                        }}
                      >
                        {item.alert_type.replace("_", " ")}
                      </Text>
                      {!isResolved && (
                        <View
                          style={{
                            backgroundColor: textColor + "20",
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 6,
                          }}
                        >
                          <Text
                            style={{
                              color: textColor,
                              fontSize: 8,
                              fontWeight: "800",
                            }}
                          >
                            {textKey}
                          </Text>
                        </View>
                      )}
                    </View>

                    <Text
                      style={{
                        color: isResolved ? "#555" : "#ddd",
                        fontSize: 13,
                        lineHeight: 18,
                        marginTop: 4,
                      }}
                    >
                      {item.description}
                    </Text>

                    {isManualEntry && (
                      <View
                        style={{
                          backgroundColor: "#1a1a1a",
                          padding: 8,
                          borderRadius: 8,
                          marginTop: 8,
                          borderWidth: 1,
                          borderColor: "#222",
                        }}
                      >
                        <Text style={{ color: "#aaa", fontSize: 11 }}>
                          Plate:{" "}
                          <Text style={{ color: "#fff", fontWeight: "bold" }}>
                            {item.plate_number}
                          </Text>
                        </Text>
                        <Text
                          style={{ color: "#aaa", fontSize: 11, marginTop: 2 }}
                        >
                          Gate:{" "}
                          <Text style={{ color: "#fff", fontWeight: "bold" }}>
                            {item.details?.gate}
                          </Text>
                        </Text>
                      </View>
                    )}

                    {/* Meta Information */}
                    <View
                      style={{
                        flexDirection: "row",
                        marginTop: 10,
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      {item.details?.userId && (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <User size={12} color="#444" />
                          <Text style={{ color: "#444", fontSize: 10 }}>
                            User {item.details.userId}
                          </Text>
                        </View>
                      )}
                      <Text style={{ color: "#333", fontSize: 10 }}>
                        {new Date(item.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </Text>
                    </View>
                  </View>

                  {isManualEntry && !isResolved && (
                    <View
                      style={{ flexDirection: "row", gap: 8, marginTop: 14 }}
                    >
                      <Pressable
                        onPress={() => rejectEntry.mutate(item._id)}
                        disabled={
                          rejectEntry.isPending || approveEntry.isPending
                        }
                        style={({ pressed }) => ({
                          flex: 1,
                          paddingVertical: 10,
                          borderRadius: 10,
                          backgroundColor: "#2a0a0a",
                          borderWidth: 1,
                          borderColor: "#ff444450",
                          alignItems: "center",
                          flexDirection: "row",
                          justifyContent: "center",
                          gap: 6,
                          opacity: pressed ? 0.7 : 1,
                        })}
                      >
                        {rejectEntry.isPending &&
                        rejectEntry.variables === item._id ? (
                          <ActivityIndicator size="small" color="#ff4444" />
                        ) : (
                          <>
                            <X size={16} color="#ff4444" />
                            <Text
                              style={{
                                color: "#ff4444",
                                fontSize: 12,
                                fontWeight: "bold",
                              }}
                            >
                              Reject
                            </Text>
                          </>
                        )}
                      </Pressable>

                      <Pressable
                        onPress={() => approveEntry.mutate(item._id)}
                        disabled={
                          approveEntry.isPending || rejectEntry.isPending
                        }
                        style={({ pressed }) => ({
                          flex: 1,
                          paddingVertical: 10,
                          borderRadius: 10,
                          backgroundColor: "#0a2a1a",
                          borderWidth: 1,
                          borderColor: "#00cc6650",
                          alignItems: "center",
                          flexDirection: "row",
                          justifyContent: "center",
                          gap: 6,
                          opacity: pressed ? 0.7 : 1,
                        })}
                      >
                        {approveEntry.isPending &&
                        approveEntry.variables === item._id ? (
                          <ActivityIndicator size="small" color="#00cc66" />
                        ) : (
                          <>
                            <Check size={16} color="#00cc66" />
                            <Text
                              style={{
                                color: "#00cc66",
                                fontSize: 12,
                                fontWeight: "bold",
                              }}
                            >
                              Approve
                            </Text>
                          </>
                        )}
                      </Pressable>
                    </View>
                  )}

                  {!isResolved && !isManualEntry && (
                    <Pressable
                      onPress={() => resolveAlert.mutate(item._id)}
                      style={({ pressed }) => ({
                        alignSelf: "center",
                        padding: 10,
                        borderRadius: 12,
                        backgroundColor: "#000",
                        borderWidth: 1,
                        borderColor: "#222",
                        opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <CheckCircle size={20} color={textColor} />
                    </Pressable>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}
