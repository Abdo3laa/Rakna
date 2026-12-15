import { StyledText } from "@/components/ui/styledText";
import { useLocationHook } from "@/hooks/Locations";
import { useQueryClient } from "@tanstack/react-query";
import type Location from "expo-location";
import { TouchableOpacity, View } from "react-native";

type DeveloperToolsProps = {
  setcoordsFull: React.Dispatch<
    React.SetStateAction<Location.LocationObjectCoords | null>
  >;
  setRouteCoordinates: React.Dispatch<React.SetStateAction<coord | null>>;
};

type coord = {
  latitude: number;
  longitude: number;
}[];
export const DeveloperToolsbuttons = ({
  setcoordsFull,
  setRouteCoordinates,
}: DeveloperToolsProps) => {
  const { initLocation, FIXED_MAYCHANGE_DEST } = useLocationHook();
  const queryClient = useQueryClient();

  if (!initLocation) return null;

  const DevButton = ({
    label,
    onPress,
  }: {
    label: string;
    onPress: () => void;
  }) => (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.6}
      className="bg-black/70 border border-red-500/40 px-2.5 py-1.5 rounded-lg"
    >
      <StyledText className="text-red-400 font-bold text-[10px]">
        {label}
      </StyledText>
    </TouchableOpacity>
  );

  return (
    <View
      style={{
        width: "70%",
        position: "absolute",
        top: 60,
        left: 12,
        right: 12,
        zIndex: 100,
      }}
      className="flex-row gap-1.5 flex-wrap"
    >
      <DevButton
        label="Teleport Garage"
        onPress={() => {
          const mockLocation = {
            latitude: FIXED_MAYCHANGE_DEST.latitude + 0.0005,
            longitude: FIXED_MAYCHANGE_DEST.longitude + 0.0005,
            altitude: 10,
            accuracy: 5,
            altitudeAccuracy: 5,
            heading: 0,
            speed: 0,
          };
          setcoordsFull(mockLocation);
          setRouteCoordinates(null);
          console.log("🚀 Teleported! You are now inside the Geofence.");
        }}
      />

      <DevButton
        label="Refresh Cache"
        onPress={async () => {
          await queryClient.invalidateQueries();
        }}
      />

      <DevButton
        label="Teleport Home"
        onPress={() => {
          const mockLocation = {
            latitude: initLocation.coords.latitude,
            longitude: initLocation.coords.longitude,
            altitude: 10,
            accuracy: 5,
            altitudeAccuracy: 5,
            heading: 0,
            speed: 0,
          };
          setcoordsFull(mockLocation);
          setRouteCoordinates(null);
          console.log("Teleported OUTSIDE");
        }}
      />
    </View>
  );
};
