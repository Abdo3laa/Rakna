import { StripeProvider } from "@stripe/stripe-react-native";
import React from "react";

export function StripeProviderWrapper({ children }: React.PropsWithChildren) {
  const publishableKey = process.env.EXPO_PUBLIC_STRIPE_PUBLISH;
  if (!publishableKey) {
    throw new Error("Set EXPO_PUBLIC_STRIPE_PUBLISH in the frontend environment.");
  }

  return <StripeProvider publishableKey={publishableKey}>{children}</StripeProvider>;
}
