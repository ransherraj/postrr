import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: "USER" | "MODERATOR" | "ADMIN";
      username: string | null;
      onboardingComplete: boolean;
    } & DefaultSession["user"];
  }

  interface User {
    role?: "USER" | "MODERATOR" | "ADMIN";
    username?: string | null;
    onboardingComplete?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: "USER" | "MODERATOR" | "ADMIN";
    username?: string | null;
    onboardingComplete?: boolean;
    invalid?: boolean;
  }
}
