import { StyledText } from "@/components/ui/styledText";
import {
    AlertTriangle,
    Car,
    CheckCircle,
    Clock,
    CreditCard,
    MapPin,
    ShieldAlert,
    User,
    X,
} from "lucide-react-native";
import React, { useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    Modal,
    Pressable,
    ScrollView,
    TouchableOpacity,
    View,
} from "react-native";
import { TransactionStatus } from "../../constants/types";
import {
    useAdminTransactions,
    useUpdateTransactionStatus,
} from "../../lib/_useAdminApi";

const STATUS_UI: Record<string, { color: string; bg: string }> = {
  COMPLETED: { color: "#50c882", bg: "rgba(80,200,130,0.12)" },
  PENDING: { color: "#E7872E", bg: "rgba(231,135,46,0.12)" },
  FAILED: { color: "#F97C7C", bg: "rgba(249,124,124,0.1)" },
  UNPAID_EXIT: { color: "#F97C7C", bg: "rgba(249,124,124,0.15)" },
  REFUNDED: { color: "#64a0ff", bg: "rgba(100,160,255,0.12)" },
  CANCELLED: { color: "#555", bg: "rgba(255,255,255,0.05)" },
};

export default function TransactionsSection() {
  const { data: transactions, isLoading } = useAdminTransactions();
  const { mutate: updateStatus, isPending: isUpdating } =
    useUpdateTransactionStatus();

  // 🆕 State للتحكم في فتح وغلق الـ Modal وتخزين الترانزاكشن المحددة
  const [selectedTx, setSelectedTx] = useState<any | null>(null);

  // دالة مساعدة لحساب مدة الركنة الكلية بالدقائق والساعات
  const calculateDuration = (start: string, end: string) => {
    if (!start || !end) return "N/A";
    const diffMs = new Date(end).getTime() - new Date(start).getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 60) return `${diffMins} Mins`;
    const hrs = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    return `${hrs}h ${mins}m`;
  };

  return (
    <Pressable style={{ flex: 1 }} onPress={() => setSelectedTx(null)}>
      <View
        style={{
          flex: 1,
          backgroundColor: "#0a0a0a",
          paddingHorizontal: 16,
          paddingTop: 16,
        }}
      >
        {/* Header Card */}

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
          <StyledText
            style={{
              color: "#e8e8e8",
              fontSize: 18,
              fontFamily: "Titillium_700Bold",
            }}
          >
            Transactions
          </StyledText>
          <StyledText
            style={{
              color: "#555",
              fontSize: 11,
              fontFamily: "Titillium_400Regular",
              marginTop: 2,
            }}
          >
            Click on any transaction to view full parking session details and
            logistics.
          </StyledText>
        </View>

        {isLoading ? (
          <ActivityIndicator color="#E7872E" style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            data={transactions}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={{ paddingBottom: 100 }}
            ListEmptyComponent={
              <EmptyState
                title="No transactions yet"
                subtitle="Once payments are processed they will appear here."
              />
            }
            renderItem={({ item }) => {
              const statusUI = STATUS_UI[item.transactionStatus] ?? {
                color: "#555",
                bg: "#1a1a1a",
              };
              const isDebtTransaction =
                item.transactionStatus === "UNPAID_EXIT" ||
                item.transactionStatus === "FAILED";
              const isUserBlacklisted = item.user?.hasOutstandingDebt;

              return (
                // 👇 جعل الكارت قابل للضغط لفتح الـ Modal
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => setSelectedTx(item)}
                  style={{
                    backgroundColor: "#111",
                    borderWidth: 0.5,
                    borderColor: isDebtTransaction
                      ? "rgba(249,124,124,0.3)"
                      : "#1e1e1e",
                    borderRadius: 18,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    marginBottom: 6,
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        backgroundColor: statusUI.bg,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <CreditCard size={18} color={statusUI.color} />
                    </View>

                    <View style={{ flex: 1 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <StyledText
                          style={{
                            color: "#e8e8e8",
                            fontSize: 14,
                            fontFamily: "Titillium_700Bold",
                          }}
                        >
                          {item.amount / 100} EGP
                        </StyledText>
                        <StyledText
                          style={{
                            color: "#444",
                            fontSize: 11,
                            fontFamily: "Titillium_400Regular",
                          }}
                        >
                          #{item.id}
                        </StyledText>
                      </View>
                      <StyledText
                        style={{
                          color: "#555",
                          fontSize: 10,
                          fontFamily: "Titillium_400Regular",
                          marginTop: 1,
                        }}
                      >
                        {new Date(item.createdAt).toLocaleString()} ·{" "}
                        {item.paymentMethod}
                      </StyledText>
                    </View>

                    <View
                      style={{
                        backgroundColor: statusUI.bg,
                        borderRadius: 20,
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                      }}
                    >
                      <StyledText
                        style={{
                          color: statusUI.color,
                          fontSize: 10,
                          fontFamily: "Titillium_700Bold",
                        }}
                      >
                        {item.transactionStatus}
                      </StyledText>
                    </View>
                  </View>

                  {item.user && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        backgroundColor: "#161616",
                        borderRadius: 10,
                        padding: 8,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          flex: 1,
                        }}
                      >
                        <User size={12} color="#888" />
                        <StyledText
                          style={{
                            color: "#aaa",
                            fontSize: 11,
                            fontFamily: "Titillium_600SemiBold",
                          }}
                          numberOfLines={1}
                        >
                          {item.user.name}
                        </StyledText>
                      </View>
                      {isUserBlacklisted && (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                            backgroundColor: "rgba(249,124,124,0.1)",
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 6,
                          }}
                        >
                          <AlertTriangle size={10} color="#F97C7C" />
                          <StyledText
                            style={{
                              color: "#F97C7C",
                              fontSize: 9,
                              fontFamily: "Titillium_700Bold",
                            }}
                          >
                            BLACKLISTED
                          </StyledText>
                        </View>
                      )}
                    </View>
                  )}
                </TouchableOpacity>
              );
            }}
          />
        )}

        {/* ─── 🆕 MODAL التفاصيل الموسعة عند الضغط ─── */}
        <Modal
          visible={selectedTx !== null}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setSelectedTx(null)}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: "rgba(0,0,0,0.8)",
              justifyContent: "flex-end",
            }}
          >
            <View
              style={{
                backgroundColor: "#0f0f0f",
                borderTopLeftRadius: 25,
                borderTopRightRadius: 25,
                borderWidth: 0.5,
                borderColor: "#222",
                padding: 20,
                maxHeight: "80%",
              }}
            >
              {/* Modal Header */}
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 20,
                }}
              >
                <View>
                  <StyledText
                    style={{
                      color: "#fff",
                      fontSize: 16,
                      fontFamily: "Titillium_700Bold",
                    }}
                  >
                    Transaction Details
                  </StyledText>
                  <StyledText style={{ color: "#555", fontSize: 20 }}>
                    ID: #{selectedTx?.id}
                  </StyledText>
                </View>
                <TouchableOpacity
                  onPress={() => setSelectedTx(null)}
                  style={{
                    backgroundColor: "#1a1a1a",
                    padding: 8,
                    borderRadius: 50,
                  }}
                >
                  <X size={16} color="#fff" />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: 16 }}
              >
                {/* القسم المالي السريع */}
                <View
                  style={{
                    backgroundColor: "#161616",
                    padding: 14,
                    borderRadius: 15,
                    alignItems: "center",
                    borderWidth: 0.5,
                    borderColor: "#222",
                  }}
                >
                  <StyledText
                    style={{
                      color: "#555",
                      fontSize: 20,
                      fontFamily: "Titillium_400Regular",
                    }}
                  >
                    Total Amount Charged
                  </StyledText>
                  <StyledText
                    style={{
                      color:
                        STATUS_UI[selectedTx?.transactionStatus]?.color ||
                        "#fff",
                      fontSize: 28,
                      fontFamily: "Titillium_700Bold",
                      marginTop: 4,
                    }}
                  >
                    {selectedTx?.amount / 100} EGP
                  </StyledText>
                </View>

                {/* 1️⃣ بيانات العميل والحساب */}
                <StyledText
                  style={{
                    color: "#e7872e",
                    fontSize: 20,
                    fontFamily: "Titillium_700Bold",
                    textTransform: "uppercase",
                  }}
                >
                  Driver & Account Info
                </StyledText>
                <View
                  style={{
                    backgroundColor: "#111",
                    padding: 12,
                    borderRadius: 15,
                    borderWidth: 0.5,
                    borderColor: "#1e1e1e",
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                    }}
                  >
                    <StyledText style={{ color: "#555", fontSize: 20 }}>
                      Driver Name:
                    </StyledText>
                    <StyledText
                      style={{
                        color: "#ccc",
                        fontSize: 20,
                        fontFamily: "Titillium_600SemiBold",
                      }}
                    >
                      {selectedTx?.user?.name || "N/A"}
                    </StyledText>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                    }}
                  >
                    <StyledText style={{ color: "#555", fontSize: 20 }}>
                      Email:
                    </StyledText>
                    <StyledText style={{ color: "#888", fontSize: 20 }}>
                      {selectedTx?.user?.email || "N/A"}
                    </StyledText>
                  </View>
                </View>

                {/* 2️⃣ بيانات لوجستيات الجراج (Parking Session Logs) */}
                <StyledText
                  style={{
                    color: "#e7872e",
                    fontSize: 20,
                    fontFamily: "Titillium_700Bold",
                    textTransform: "uppercase",
                  }}
                >
                  Parking Session Logs
                </StyledText>
                <View
                  style={{
                    backgroundColor: "#111",
                    padding: 12,
                    borderRadius: 15,
                    borderWidth: 0.5,
                    borderColor: "#1e1e1e",
                    gap: 12,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <Car size={16} color="#888" />
                    <View
                      style={{
                        flex: 1,
                        flexDirection: "row",
                        justifyContent: "space-between",
                      }}
                    >
                      <StyledText style={{ color: "#555", fontSize: 20 }}>
                        Vehicle Plate:
                      </StyledText>
                      <StyledText
                        style={{
                          color: "#fff",
                          fontSize: 20,
                          fontFamily: "Titillium_700Bold",
                        }}
                      >
                        {selectedTx?.parkingSession?.vehicle?.plate ||
                          "Unknown"}
                      </StyledText>
                    </View>
                  </View>

                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <MapPin size={16} color="#888" />
                    <View
                      style={{
                        flex: 1,
                        flexDirection: "row",
                        justifyContent: "space-between",
                      }}
                    >
                      <StyledText style={{ color: "#555", fontSize: 20 }}>
                        Assigned Slot:
                      </StyledText>
                      <StyledText
                        style={{
                          color: "#E7872E",
                          fontSize: 20,
                          fontFamily: "Titillium_700Bold",
                        }}
                      >
                        Slot {selectedTx?.parkingSession?.slotId || "N/A"}
                      </StyledText>
                    </View>
                  </View>

                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <Clock size={16} color="#888" />
                    <View style={{ flex: 1, gap: 4 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                        }}
                      >
                        <StyledText style={{ color: "#555", fontSize: 20 }}>
                          Entry Time:
                        </StyledText>
                        <StyledText style={{ color: "#aaa", fontSize: 20 }}>
                          {selectedTx?.parkingSession?.entryTime
                            ? new Date(
                                selectedTx.parkingSession.entryTime,
                              ).toLocaleString()
                            : "N/A"}
                        </StyledText>
                      </View>
                      <View
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                        }}
                      >
                        <StyledText style={{ color: "#555", fontSize: 20 }}>
                          Exit Time:
                        </StyledText>
                        <StyledText style={{ color: "#aaa", fontSize: 20 }}>
                          {selectedTx?.parkingSession?.exitTime
                            ? new Date(
                                selectedTx.parkingSession.exitTime,
                              ).toLocaleString()
                            : "Still Inside"}
                        </StyledText>
                      </View>
                      <View
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                          marginTop: 4,
                          borderTopWidth: 0.5,
                          borderColor: "#222",
                          paddingTop: 4,
                        }}
                      >
                        <StyledText style={{ color: "#555", fontSize: 20 }}>
                          Total Duration:
                        </StyledText>
                        <StyledText
                          style={{
                            color: "#50c882",
                            fontSize: 20,
                            fontFamily: "Titillium_700Bold",
                          }}
                        >
                          {calculateDuration(
                            selectedTx?.parkingSession?.entryTime,
                            selectedTx?.parkingSession?.exitTime,
                          )}
                        </StyledText>
                      </View>
                    </View>
                  </View>

                  {/* حالة المخالفة (لو السيشن فيها مشكلة خروج دون دفع أو خلافه) */}
                  {selectedTx?.parkingSession?.involvedInConflict && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        backgroundColor: "rgba(249,124,124,0.08)",
                        padding: 8,
                        borderRadius: 8,
                        borderWidth: 0.5,
                        borderColor: "rgba(249,124,124,0.2)",
                      }}
                    >
                      <ShieldAlert size={14} color="#F97C7C" />
                      <StyledText
                        style={{
                          color: "#F97C7C",
                          fontSize: 20,
                          fontFamily: "Titillium_600SemiBold",
                          flex: 1,
                        }}
                      >
                        This session was involved in a slot/gate violation
                        conflict.
                      </StyledText>
                    </View>
                  )}
                </View>

                {/* زر تأكيد الكاش اليدوي يظهر أيضاً هنا داخل الـ Modal للراحة */}
                {selectedTx?.transactionStatus === "PENDING" && (
                  <TouchableOpacity
                    disabled={isUpdating}
                    onPress={() => {
                      updateStatus({
                        id: selectedTx.id,
                        status: TransactionStatus.COMPLETED,
                      });
                      setSelectedTx(null); // اغلق بعد التأكيد
                    }}
                    style={{
                      backgroundColor: "#50c882",
                      borderRadius: 12,
                      paddingVertical: 12,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      marginTop: 10,
                    }}
                  >
                    <CheckCircle size={16} color="#000" />
                    <StyledText
                      style={{
                        color: "#000",
                        fontSize: 13,
                        fontFamily: "Titillium_700Bold",
                      }}
                    >
                      Confirm Manual Cash Payment
                    </StyledText>
                  </TouchableOpacity>
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    </Pressable>
  );
}

function EmptyState({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View
      style={{
        backgroundColor: "#111",
        borderWidth: 0.5,
        borderColor: "#1e1e1e",
        borderStyle: "dashed",
        borderRadius: 18,
        padding: 24,
      }}
    >
      <StyledText
        style={{
          color: "#d0d0d0",
          fontSize: 14,
          fontFamily: "Titillium_700Bold",
        }}
      >
        {title}
      </StyledText>
      <StyledText
        style={{
          color: "#444",
          fontSize: 12,
          fontFamily: "Titillium_400Regular",
          marginTop: 4,
        }}
      >
        {subtitle}
      </StyledText>
    </View>
  );
}
