import { StyledText } from "@/components/ui/styledText";
import {
    ParkingSessionStatus,
    PaymentMethod,
    TransactionStatus,
} from "@/constants/types";
import {
    Activity,
    AlertTriangle,
    Car,
    CheckCircle,
    Clock,
    CreditCard,
    Pencil,
    Timer,
    User,
    X,
} from "lucide-react-native";
import { useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    Modal,
    Pressable,
    ScrollView,
    Text,
    TouchableOpacity,
    TouchableWithoutFeedback,
    View,
} from "react-native";
import { z } from "zod";
import {
    ParkingSession,
    useAdminSessions,
    useCompleteCashPayment,
    useEditSession,
    useForceCancel,
} from "../../lib/_useAdminApi";
import AdminModal from "./AdminModal";

const STATUS: Record<string, { color: string; bg: string }> = {
  ACTIVE: { color: "#50c882", bg: "rgba(80,200,130,0.12)" },
  COMPLETED: { color: "#888", bg: "#1a1a1a" },
  CANCELLED: { color: "#F97C7C", bg: "rgba(249,124,124,0.1)" },
};

const TX_STATUS_COLORS: Record<string, string> = {
  COMPLETED: "#50c882",
  PENDING: "#E7872E",
  FAILED: "#F97C7C",
  UNPAID_EXIT: "#F97C7C",
};

const confirmSchema = z.object({});
type ConfirmSchema = z.infer<typeof confirmSchema>;

const editSchema = z.object({
  slotId: z.string().min(1, "Slot ID is required"),
  status: z.enum(["ACTIVE", "COMPLETED", "CANCELLED"]),
});
type EditSchema = z.infer<typeof editSchema>;

type ConfirmConfig = {
  title: string;
  subtitle: string;
  submitLabel: string;
  icon: "warning" | "cash";
  onConfirm: () => void;
};

export default function SessionsSection() {
  const { data: sessions, isLoading } = useAdminSessions();
  const forceCancel = useForceCancel();
  const completeCash = useCompleteCashPayment();
  const editSessionMutation = useEditSession();

  // States
  const [confirmConfig, setConfirmConfig] = useState<ConfirmConfig | null>(
    null,
  );
  const [editSessionItem, setEditSessionItem] = useState<ParkingSession | null>(
    null,
  );
  const [selectedSession, setSelectedSession] = useState<any | null>(null); // 🆕 لفتح مودال التفاصيل

  const handleForceCancel = (id: number) => {
    setConfirmConfig({
      title: "Force Cancel Session",
      subtitle:
        "This will immediately cancel the session with no payment charged. The slot will be freed and the user will be notified.",
      submitLabel: "Force Cancel",
      icon: "warning",
      onConfirm: () => forceCancel.mutate(id),
    });
  };

  const handleCompleteCash = (id: number) => {
    setConfirmConfig({
      title: "Confirm Cash Payment",
      subtitle:
        "Confirm that cash has been received. This will mark the transaction as completed and send the gate open command.",
      submitLabel: "Confirm & Open Gate",
      icon: "cash",
      onConfirm: () => completeCash.mutate(id),
    });
  };

  // دالة مساعدة لحساب فرق توقيت الركنة
  const calculateDuration = (start: string, end: string | null) => {
    const exitTime = end ? new Date(end).getTime() : new Date().getTime();
    const diffMs = exitTime - new Date(start).getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 60) return `${diffMins} Mins`;
    return `${Math.floor(diffMins / 60)}h ${diffMins % 60}m`;
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#0a0a0a",
        paddingHorizontal: 16,
        paddingTop: 16,
      }}
    >
      {/* Header */}
      <View
        style={{
          backgroundColor: "#111",
          borderWidth: 0.5,
          borderColor: "#1e1e1e",
          borderRadius: 20,
          padding: 16,
          marginBottom: 12,
        }}
      >
        <Text
          style={{
            color: "#e8e8e8",
            fontSize: 18,
            fontFamily: "Titillium_700Bold",
          }}
        >
          Sessions
        </Text>
        <Text
          style={{
            color: "#555",
            fontSize: 11,
            fontFamily: "Titillium_400Regular",
            marginTop: 2,
          }}
        >
          Review live metrics, manage gate control overrides and session states.
        </Text>
      </View>

      {isLoading ? (
        <ActivityIndicator color="#E7872E" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={sessions ?? []}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={{ paddingBottom: 100, gap: 8 }}
          ListEmptyComponent={() => (
            <View style={{ alignItems: "center", paddingVertical: 40 }}>
              <StyledText style={{ color: "#444" }}>
                No Sessions Found
              </StyledText>
            </View>
          )}
          renderItem={({ item }) => {
            const sc = STATUS[item.status] ?? { color: "#555", bg: "#1a1a1a" };
            const latestTx = item.paymentTransaction?.[0]; // أول عنصر هو الأحدث بناءً على ترتيب الباك اند
            const isCashPending =
              latestTx?.transactionStatus === TransactionStatus.PENDING &&
              latestTx?.paymentMethod === PaymentMethod.CASH;
            const isActive = item.status === ParkingSessionStatus.ACTIVE;

            return (
              <Pressable
                onPress={() => setSelectedSession(item)} // 🆕 الضغط يفتح المودال التفصيلي
                style={({ pressed }) => ({
                  backgroundColor: "#111",
                  borderWidth: 0.5,
                  borderColor: pressed ? "#333" : "#1e1e1e",
                  borderRadius: 18,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                })}
              >
                {/* Icon */}
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    backgroundColor: isActive
                      ? "rgba(80,200,130,0.1)"
                      : "rgba(255,255,255,0.03)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Timer size={18} color={isActive ? "#50c882" : "#555"} />
                </View>

                {/* Info */}
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      color: "#e8e8e8",
                      fontSize: 13,
                      fontFamily: "Titillium_700Bold",
                    }}
                  >
                    #{item.id} — {item.user?.name ?? `User ${item.userId}`}
                  </Text>
                  <Text
                    style={{
                      color: "#666",
                      fontSize: 11,
                      fontFamily: "Titillium_400Regular",
                      marginTop: 1,
                    }}
                  >
                    Slot:{" "}
                    <Text style={{ color: "#E7872E" }}>
                      {item.slotId ?? "—"}
                    </Text>{" "}
                    · {item.vehicle?.plate ?? "No plate"}
                  </Text>
                  <Text style={{ color: "#444", fontSize: 10, marginTop: 2 }}>
                    Duration:{" "}
                    {calculateDuration(item.entryTime, item.exitTime ?? null)}
                  </Text>

                  {/* Badges row */}
                  <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
                    <View
                      style={{
                        backgroundColor: sc.bg,
                        borderRadius: 20,
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                      }}
                    >
                      <Text
                        style={{
                          color: sc.color,
                          fontSize: 10,
                          fontFamily: "Titillium_700Bold",
                        }}
                      >
                        {item.status}
                      </Text>
                    </View>

                    {item.totalCost !== undefined && item.totalCost > 0 && (
                      <View
                        style={{
                          backgroundColor: "rgba(231,135,46,0.12)",
                          borderRadius: 20,
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                        }}
                      >
                        <Text
                          style={{
                            color: "#E7872E",
                            fontSize: 10,
                            fontFamily: "Titillium_700Bold",
                          }}
                        >
                          {item.totalCost} EGP
                        </Text>
                      </View>
                    )}

                    {isCashPending && (
                      <View
                        style={{
                          backgroundColor: "rgba(231,135,46,0.08)",
                          borderRadius: 20,
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                          borderWidth: 0.5,
                          borderColor: "rgba(231,135,46,0.3)",
                        }}
                      >
                        <Text
                          style={{
                            color: "#E7872E",
                            fontSize: 10,
                            fontFamily: "Titillium_700Bold",
                          }}
                        >
                          CASH PENDING
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                {/* Quick Actions Container */}
                <View
                  style={{ flexDirection: "row", alignItems: "center" }}
                  pointerEvents="box-none"
                >
                  <Pressable
                    onPress={() => setEditSessionItem(item)}
                    style={{ padding: 6 }}
                  >
                    <Pencil size={14} color="#4da6ff" />
                  </Pressable>

                  {isActive && (
                    <Pressable
                      onPress={() => handleForceCancel(item.id)}
                      style={{ padding: 6 }}
                    >
                      <X size={15} color="#F97C7C" />
                    </Pressable>
                  )}

                  {isCashPending && (
                    <Pressable
                      onPress={() => handleCompleteCash(item.id)}
                      style={{ padding: 6 }}
                    >
                      <CheckCircle size={15} color="#50c882" />
                    </Pressable>
                  )}
                </View>
              </Pressable>
            );
          }}
        />
      )}

      {/* ─── 🆕 MODAL التفاصيل الموسعة للجلسة عند الضغط عليها ─── */}
      <Modal
        visible={selectedSession !== null}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setSelectedSession(null)}
      >
        {/* 🌟 فكرة الإغلاق عند الضغط بالخارج: استخدام Pressable ممتد يغطي الشاشة كاملة */}
        <Pressable
          onPress={() => setSelectedSession(null)}
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.85)",
            justifyContent: "flex-end",
          }}
        >
          {/* هنا نستخدم TouchableWithoutFeedback عشان نمنع نقرة محتوى الكارت من إغلاق المودال */}
          <TouchableWithoutFeedback>
            <View
              style={{
                backgroundColor: "#0f0f0f",
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                borderWidth: 0.5,
                borderColor: "#222",
                padding: 20,
                maxHeight: "85%",
              }}
            >
              {/* Header */}
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 16,
                }}
              >
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                >
                  <Activity size={16} color="#E7872E" />
                  <Text
                    style={{
                      color: "#fff",
                      fontSize: 16,
                      fontFamily: "Titillium_700Bold",
                    }}
                  >
                    Session Blueprint
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setSelectedSession(null)}
                  style={{
                    backgroundColor: "#1a1a1a",
                    padding: 6,
                    borderRadius: 50,
                  }}
                >
                  <X size={16} color="#fff" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: 14 }}
              >
                {/* كارت العداد المالي الحالي */}
                <View
                  style={{
                    backgroundColor: "#161616",
                    padding: 14,
                    borderRadius: 16,
                    borderColor: "#222",
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <View>
                    <Text style={{ color: "#555", fontSize: 11 }}>
                      Accrued Session Fee
                    </Text>
                    <Text
                      style={{
                        color: "#fff",
                        fontSize: 24,
                        fontFamily: "Titillium_700Bold",
                        marginTop: 2,
                      }}
                    >
                      {(selectedSession?.paymentTransaction[0].amount ?? 0) /
                        100}{" "}
                      EGP
                    </Text>
                  </View>
                  <View
                    style={{
                      backgroundColor: STATUS[selectedSession?.status]?.bg,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 10,
                    }}
                  >
                    <Text
                      style={{
                        color: STATUS[selectedSession?.status]?.color,
                        fontSize: 11,
                        fontFamily: "Titillium_700Bold",
                      }}
                    >
                      {selectedSession?.status}
                    </Text>
                  </View>
                </View>

                {/* 1. Driver & Hardware Connections */}
                <Text
                  style={{
                    color: "#555",
                    fontSize: 11,
                    fontFamily: "Titillium_700Bold",
                    textTransform: "uppercase",
                    letterSpacing: 0.5,
                  }}
                >
                  Hardware & Logistics
                </Text>
                <View
                  style={{
                    backgroundColor: "#111",
                    padding: 12,
                    borderRadius: 16,
                    borderWidth: 0.5,
                    borderColor: "#1e1e1e",
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <User size={14} color="#666" />
                    <Text style={{ color: "#aaa", fontSize: 12, flex: 1 }}>
                      Driver:
                    </Text>
                    <Text
                      style={{
                        color: "#fff",
                        fontSize: 12,
                        fontFamily: "Titillium_600SemiBold",
                      }}
                    >
                      {selectedSession?.user?.name ?? "Guest Driver"}
                    </Text>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Car size={14} color="#666" />
                    <Text style={{ color: "#aaa", fontSize: 12, flex: 1 }}>
                      Vehicle Plate:
                    </Text>
                    <Text
                      style={{
                        color: "#fff",
                        fontSize: 12,
                        fontFamily: "Titillium_700Bold",
                      }}
                    >
                      {selectedSession?.vehicle?.plate ?? "N/A"}
                    </Text>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Timer size={14} color="#666" />
                    <Text style={{ color: "#aaa", fontSize: 12, flex: 1 }}>
                      Assigned Slot:
                    </Text>
                    <Text
                      style={{
                        color: "#E7872E",
                        fontSize: 12,
                        fontFamily: "Titillium_700Bold",
                      }}
                    >
                      Slot {selectedSession?.slotId ?? "None"}
                    </Text>
                  </View>
                </View>

                {/* 2. Timeline Info */}
                <Text
                  style={{
                    color: "#555",
                    fontSize: 11,
                    fontFamily: "Titillium_700Bold",
                    textTransform: "uppercase",
                    letterSpacing: 0.5,
                  }}
                >
                  Time Logs
                </Text>
                <View
                  style={{
                    backgroundColor: "#111",
                    padding: 12,
                    borderRadius: 16,
                    borderWidth: 0.5,
                    borderColor: "#1e1e1e",
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Clock size={14} color="#666" />
                    <Text style={{ color: "#aaa", fontSize: 12, flex: 1 }}>
                      Check-In:
                    </Text>
                    <Text style={{ color: "#ccc", fontSize: 11 }}>
                      {selectedSession?.entryTime
                        ? new Date(selectedSession.entryTime).toLocaleString()
                        : "—"}
                    </Text>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Clock size={14} color="#666" />
                    <Text style={{ color: "#aaa", fontSize: 12, flex: 1 }}>
                      Check-Out:
                    </Text>
                    <Text style={{ color: "#ccc", fontSize: 11 }}>
                      {selectedSession?.exitTime
                        ? new Date(selectedSession.exitTime).toLocaleString()
                        : "Still Parking"}
                    </Text>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      borderTopWidth: 0.5,
                      borderColor: "#222",
                      paddingTop: 8,
                    }}
                  >
                    <Clock size={14} color="#50c882" />
                    <Text style={{ color: "#aaa", fontSize: 12, flex: 1 }}>
                      Total Session Duration:
                    </Text>
                    <Text
                      style={{
                        color: "#50c882",
                        fontSize: 12,
                        fontFamily: "Titillium_700Bold",
                      }}
                    >
                      {selectedSession
                        ? calculateDuration(
                            selectedSession.entryTime,
                            selectedSession.exitTime,
                          )
                        : "—"}
                    </Text>
                  </View>
                </View>

                {/* 3. Payment Transactions History (🆕 لوج العمليات بالكامل) */}
                <Text
                  style={{
                    color: "#555",
                    fontSize: 11,
                    fontFamily: "Titillium_700Bold",
                    textTransform: "uppercase",
                    letterSpacing: 0.5,
                  }}
                >
                  Transactions Linked (
                  {selectedSession?.paymentTransaction?.length ?? 0})
                </Text>
                <View style={{ gap: 6 }}>
                  {selectedSession?.paymentTransaction?.map((tx: any) => (
                    <View
                      key={tx.id}
                      style={{
                        backgroundColor: "#141414",
                        padding: 10,
                        borderRadius: 12,
                        borderWidth: 0.5,
                        borderColor: "#222",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <CreditCard size={14} color="#888" />
                        <View>
                          <Text
                            style={{
                              color: "#eee",
                              fontSize: 11,
                              fontFamily: "Titillium_600SemiBold",
                            }}
                          >
                            #{tx.id} · {tx.paymentMethod}
                          </Text>
                          <Text style={{ color: "#444", fontSize: 9 }}>
                            {new Date(tx.createdAt).toLocaleTimeString()}
                          </Text>
                        </View>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text
                          style={{
                            color: "#fff",
                            fontSize: 11,
                            fontFamily: "Titillium_700Bold",
                          }}
                        >
                          {tx.amount / 100} EGP
                        </Text>
                        <Text
                          style={{
                            color:
                              TX_STATUS_COLORS[tx.transactionStatus] || "#888",
                            fontSize: 9,
                            fontFamily: "Titillium_700Bold",
                            marginTop: 1,
                          }}
                        >
                          {tx.transactionStatus}
                        </Text>
                      </View>
                    </View>
                  ))}
                  {(!selectedSession?.paymentTransaction ||
                    selectedSession.paymentTransaction.length === 0) && (
                    <Text
                      style={{
                        color: "#444",
                        fontSize: 11,
                        fontStyle: "italic",
                        paddingLeft: 4,
                      }}
                    >
                      No transactions generated yet.
                    </Text>
                  )}
                </View>
              </ScrollView>
            </View>
          </TouchableWithoutFeedback>
        </Pressable>
      </Modal>

      {/* 1. Confirmation Modal (Cancel / Cash) */}
      <AdminModal<ConfirmSchema>
        visible={!!confirmConfig}
        onClose={() => setConfirmConfig(null)}
        title={confirmConfig?.title ?? ""}
        subtitle={confirmConfig?.subtitle}
        schema={confirmSchema}
        fields={[]}
        submitLabel={confirmConfig?.submitLabel ?? "Confirm"}
        isLoading={forceCancel.isPending || completeCash.isPending}
        onSubmit={() => {
          confirmConfig?.onConfirm();
          setConfirmConfig(null);
        }}
      >
        <View
          style={{ alignItems: "center", paddingVertical: 8, marginBottom: 4 }}
        >
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 16,
              backgroundColor:
                confirmConfig?.icon === "warning"
                  ? "rgba(249,124,124,0.12)"
                  : "rgba(231,135,46,0.12)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {confirmConfig?.icon === "warning" ? (
              <AlertTriangle size={24} color="#F97C7C" />
            ) : (
              <CheckCircle size={24} color="#E7872E" />
            )}
          </View>
        </View>
      </AdminModal>

      {/* 2. Edit Session Modal */}
      <AdminModal<EditSchema>
        visible={!!editSessionItem}
        onClose={() => setEditSessionItem(null)}
        title={`Edit Session #${editSessionItem?.id}`}
        subtitle="Update session slot or status manually."
        schema={editSchema}
        defaultValues={{
          slotId: editSessionItem?.slotId ?? "",
          status: editSessionItem?.status ?? "ACTIVE",
        }}
        fields={[
          { name: "slotId", label: "Slot ID", placeholder: "e.g. A1" },
          {
            name: "status",
            label: "Status (ACTIVE, COMPLETED, CANCELLED)",
            placeholder: "ACTIVE",
          },
        ]}
        submitLabel="Save Changes"
        isLoading={editSessionMutation.isPending}
        onSubmit={(data) => {
          if (editSessionItem) {
            editSessionMutation.mutate(
              { id: editSessionItem.id, data },
              { onSuccess: () => setEditSessionItem(null) },
            );
          }
        }}
      />
    </View>
  );
}
