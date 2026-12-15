import Button from "@/components/ui/buttonfg";
import { toastConfig } from "@/components/ui/customToast";
import { AuthProvider, useAuth } from "@/hooks/Auth";
import { AdminSocketProvider } from "@/hooks/SocketContextAdmin";
import { useUser } from "@/hooks/useUsers";
import { auth } from "@/services/firebaseConfig";
import { signOut } from "@/services/signout";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { ThemeProvider } from "@react-navigation/native";
import { PortalHost } from "@rn-primitives/portal";
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { useFonts } from "expo-font";
import {
  Slot,
  useRootNavigationState,
  useRouter,
  useSegments,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useColorScheme } from "nativewind";
import React, { useEffect } from "react";
import "react-native-reanimated";
import Toast from "react-native-toast-message";
import "../../global.css";
import { DarkTheme, DefaultTheme } from "../components/Themed";

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary
} from "expo-router";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {},
  },
});

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require("../../assets/fonts/SpaceMono-Regular.ttf"),
    Titillium_Reg: require("../../assets/fonts/TitilliumWeb-Regular.ttf"),
    Titillium_Bold: require("../../assets/fonts/TitilliumWeb-Bold.ttf"),
    Titillium_Light: require("../../assets/fonts/TitilliumWeb-Light.ttf"),
    Titillium_SemiBold: require("../../assets/fonts/TitilliumWeb-SemiBold.ttf"),
    Titillium_Black: require("../../assets/fonts/TitilliumWeb-Black.ttf"),
    Titillium_ExtraLight: require("../../assets/fonts/TitilliumWeb-ExtraLight.ttf"),
    ...FontAwesome.font,
  });

  // Expo Router uses Error Boundaries to catch errors in the navigation tree.
  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RootLayoutNav />
      </AuthProvider>
    </QueryClientProvider>
  );
}

function RootLayoutNav() {
  const router = useRouter();
  const { colorScheme, setColorScheme } = useColorScheme();
  const qt = useQueryClient();
  const segments = useSegments();
  const { firebaseUser, isFirebaseLoading } = useAuth();
  const { data: userData, isLoading: isDbLoading, isFetched } = useUser();
  const navigationState = useRootNavigationState();
  const inAuthGroup = segments[0] === "(auth)";
  const inOnboardingStackGroup = segments[0] === "(onboard)";
  const inTabs = segments[0] === "(tabs)";

  useEffect(() => {
    if (isFirebaseLoading || !navigationState?.key) return;

    if (firebaseUser && isDbLoading) return;

    if (firebaseUser && !isFetched && !userData) return;

    if (!firebaseUser && !inAuthGroup) {
      if (!inAuthGroup) {
        router.replace("/(auth)/login");
      }
    } else if (firebaseUser && !userData) {
      console.log(userData);
      if (!inOnboardingStackGroup) {
        router.replace("/(onboard)");
      }
    } else if (firebaseUser && userData) {
      if (inAuthGroup || inOnboardingStackGroup || inTabs) {
        if (userData.role === "ADMIN") {
          router.replace("/(admin)");
        } else {
          if (!inTabs) {
            router.replace("/(tabs)");
          }
        }
      }
    }
  }, [
    firebaseUser,
    isDbLoading,
    segments,
    isFirebaseLoading,
    userData,
    router,
    navigationState?.key,
  ]);

  useEffect(() => {
    setColorScheme("dark");
  }, []);

  if (isDbLoading) {
    return (
      <>
        <ThemeProvider
          value={colorScheme === "dark" ? DarkTheme : DefaultTheme}
        >
          <Button
            onPress={() => {
              qt.clear();
              signOut(auth);
            }}
            title="sign out"
          ></Button>
          <Slot />

          <PortalHost />
        </ThemeProvider>
      </>
    );
  }

  return (
    <>
      <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
        <AdminSocketProvider>
          <Button
            onPress={() => {
              qt.clear();
              signOut(auth);
            }}
          ></Button>
          <Slot />
        </AdminSocketProvider>
        <PortalHost />
      </ThemeProvider>
      <Toast config={toastConfig} />
    </>
  );
}
