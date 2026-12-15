import { GoogleSignin } from "@react-native-google-signin/google-signin";

export const registerGoogleToken = (): void => {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  if (!webClientId) {
    throw new Error("Missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in the frontend environment.");
  }

  GoogleSignin.configure({ webClientId });
};
