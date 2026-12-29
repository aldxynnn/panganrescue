import { spawn } from "node:child_process";
import path from "node:path";

const BASE_URL = "http://127.0.0.1:3100";

async function isServerReady(): Promise<boolean> {
  try {
    const response = await fetch(BASE_URL);
    return response.status < 500;
  } catch {
    return false;
  }
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  if (!process.env.CI && (await isServerReady())) {
    return async () => {};
  }

  const nextBin = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const serverProcess = spawn(
    process.execPath,
    [nextBin, "start", "-p", "3100", "-H", "127.0.0.1"],
    {
      stdio: "ignore",
      env: {
        ...process.env,
        PANGANRESCUE_FORCE_DEMO: "true",
        PANGANRESCUE_PUBLIC_DEMO_PASSWORD: "playwright-fixture",
        NEXT_PUBLIC_SUPABASE_URL: "",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
        NEXT_PUBLIC_APP_URL: BASE_URL,
      },
    },
  );

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (serverProcess.exitCode !== null) {
      throw new Error(`Next.js server exited prematurely with code ${serverProcess.exitCode}.`);
    }
    if (await isServerReady()) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  if (!(await isServerReady())) {
    serverProcess.kill("SIGKILL");
    throw new Error(`Next.js server at ${BASE_URL} did not become ready within 60s.`);
  }

  return async () => {
    if (serverProcess.exitCode === null && !serverProcess.killed) {
      serverProcess.kill("SIGTERM");
    }
  };
}
