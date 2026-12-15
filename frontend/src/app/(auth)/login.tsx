import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import Button from "@/components/ui/buttonfg";
import DismissKeyboardView from "@/components/ui/DismissKeyboardView";
import InputFieldNaked from "@/components/ui/inputNaked";
import { StyledText } from "@/components/ui/styledText";

import { Link, useRouter } from "expo-router";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { Terminal, UserRoundKey } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { app } from "../../services/firebaseConfig";

export default function Login() {
  const auth = getAuth(app);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmitLogin = async () => {
    try {
      setLoading(true);

      setErrorMsg("");
      await signInWithEmailAndPassword(auth, email, password);
      setLoading(false);

      // no need to replace the onAuth will run the context and the layout will redirect
      // router.replace("/(tabs)");
    } catch (error: any) {
      setErrorMsg(error.message);
      setLoading(false);
      setTimeout(() => {
        setErrorMsg("");
      }, 5000);
    }
  };

  return (
    <DismissKeyboardView>
      <View className="flex-1 p-6 justify-center bg-black">
        <StyledText className="text-3xl font-titillium-bold mb-8 justify-center w-full text-center text-white">
          Smart Parking
        </StyledText>

        <View className="gap-2">
          <InputFieldNaked
            headerLabel="Email Address"
            label="Email"
            placeholder="example@gmail.com"
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              if (errorMsg) setErrorMsg("");
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            isError={
              errorMsg.toLowerCase().includes("email") ||
              errorMsg.toLowerCase().includes("user")
            }
            errorMessage={
              errorMsg.toLowerCase().includes("email") ? errorMsg : ""
            }
          />

          <InputFieldNaked
            headerLabel="Security"
            label="Password"
            placeholder="••••••••"
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              if (errorMsg) setErrorMsg("");
            }}
            secureTextEntry
            isError={errorMsg.toLowerCase().includes("password")}
            errorMessage={
              errorMsg.toLowerCase().includes("password") ? errorMsg : ""
            }
          />
          <View className="mt-4 gap-4">
            <Button
              font="Titillium_Bold"
              disabled={loading}
              onPress={handleSubmitLogin}
              title={loading ? "" : "Login"}
              Icon={loading ? undefined : undefined}
            >
              {loading && <ActivityIndicator color="#fff" size="small" />}
            </Button>

            <Button
              Icon={UserRoundKey}
              onPress={() => {
                console.log("Google Sign-In initiated");
                // handleGoogleLogin();
              }}
              title="Sign in with Google"
            />
          </View>

          <View className="flex-row justify-center gap-1 mt-6">
            <StyledText className="text-garage-500">
              {"Don't have an account yet?"}
            </StyledText>
            <Link href="/(auth)/signup">
              <StyledText className="text-main-900 font-titillium-bold">
                Register
              </StyledText>
            </Link>
          </View>
        </View>

        {errorMsg !== "" &&
        !errorMsg.toLowerCase().includes("email") &&
        !errorMsg.toLowerCase().includes("password") ? (
          <Alert
            icon={Terminal}
            className="mt-6 border-destructive bg-garage-950"
          >
            <AlertTitle className="text-destructive">System Error</AlertTitle>
            <AlertDescription className="text-white">
              {errorMsg}
            </AlertDescription>
          </Alert>
        ) : null}
      </View>
    </DismissKeyboardView>
  );
}
