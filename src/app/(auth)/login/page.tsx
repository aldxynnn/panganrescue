import { LoginForm } from "./login-form";

export default function LoginPage() {
  // This value reaches the browser. Only isolated demo deployments should opt in.
  return <LoginForm demoPassword={process.env.PANGANRESCUE_PUBLIC_DEMO_PASSWORD ?? ""} />;
}
