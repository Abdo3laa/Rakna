import { useUser } from "@/hooks/useUsers";
import { useRequestManualEntry } from "@/lib/_useAdminApi";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ShieldAlert } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import Toast from "react-native-toast-message";

interface SOCButtonProps {
  gate?: string;
}

export const SOCRequestButton = ({ gate = "gate1" }: SOCButtonProps) => {
  const { data: user } = useUser();
  const { mutate, isPending } = useRequestManualEntry();
  const [alreadyRequested, setAlreadyRequested] = useState(false);

  const vehicleId = user?.Vehicles?.[0]?.id;
  const storageKey = `manual_entry_requested:${vehicleId}:${gate}`;

  useEffect(() => {
    if (!vehicleId) return;
    AsyncStorage.getItem(storageKey).then((value) => {
      if (value === "true") setAlreadyRequested(true);
    });
  }, [vehicleId]);

  const handlePress = () => {
    if (!vehicleId) {
      Toast.show({
        type: "error",
        text1: "No Vehicle Found",
        text2: "Please add a vehicle to your profile first.",
      });
      return;
    }

    if (alreadyRequested) return;

    setAlreadyRequested(true);
    AsyncStorage.setItem(storageKey, "true"); // مفيش await، يحصل في الخلفية

    mutate({ vehicleId, gate });
  };

  const isDisabled = isPending || alreadyRequested;

  return (
    <View className="mt-4 mb-4 px-4">
      <TouchableOpacity
        onPress={handlePress}
        disabled={isDisabled}
        activeOpacity={0.7}
        className={`flex-row items-center justify-center gap-3 p-4 rounded-2xl border ${
          isDisabled
            ? "bg-garage-900 border-garage-800"
            : "bg-danger-700/10 border-danger-700/30"
        }`}
      >
        {isPending ? (
          <ActivityIndicator color="#E7872E" />
        ) : alreadyRequested ? (
          <>
            <ShieldAlert size={22} color="#6B7280" />
            <View>
              <Text className="text-garage-400 font-titillium_bold text-sm">
                Request Sent
              </Text>
              <Text className="text-garage-500 font-titillium text-xs mt-0.5">
                Security has been notified
              </Text>
            </View>
          </>
        ) : (
          <>
            <ShieldAlert size={22} color="#E7872E" />
            <View>
              <Text className="text-main-50 font-titillium_bold text-sm">
                Camera Failed?
              </Text>
              <Text className="text-garage-300 font-titillium text-xs mt-0.5">
                Request manual entry from security
              </Text>
            </View>
          </>
        )}
      </TouchableOpacity>
    </View>
  );
};
