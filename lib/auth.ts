import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";

function slugFromEmail(email: string) {
  const base = email.split("@")[0]?.toLowerCase().replace(/[^a-z0-9]/g, "") || "member";
  return `${base}${Math.floor(Math.random() * 9000 + 1000)}`;
}

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma) as NextAuthOptions["adapter"],
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
      allowDangerousEmailAccountLinking: false,
    }),
    ...(process.env.AUTH_TEST_LOGIN === "true"
      ? [
          CredentialsProvider({
            id: "test",
            name: "Test Login",
            credentials: {
              email: { label: "Email", type: "email" },
              password: { label: "Password", type: "password" },
            },
            async authorize(credentials) {
              if (process.env.AUTH_TEST_LOGIN !== "true") return null;
              if (!credentials?.email || !credentials.password) return null;
              if (credentials.password !== process.env.TEST_LOGIN_SECRET) return null;
              const user = await prisma.user.findUnique({
                where: { email: credentials.email },
              });
              if (!user || user.deletedAt) return null;
              return user;
            },
          }),
        ]
      : []),
  ],
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },
  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-next-auth.session-token"
          : "next-auth.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },
  pages: {
    signIn: "/auth/signin",
    signOut: "/auth/logged-out",
  },
  callbacks: {
    async signIn({ user, account }) {
      if (!account) return false;
      if (account.provider === "test") {
        return process.env.AUTH_TEST_LOGIN === "true";
      }
      if (account.provider !== "google") return false;

      const linked = await prisma.account.findUnique({
        where: {
          provider_providerAccountId: {
            provider: "google",
            providerAccountId: account.providerAccountId,
          },
        },
      });

      if (linked && user.email) {
        const emailOwner = await prisma.user.findUnique({
          where: { email: user.email },
        });
        if (emailOwner && emailOwner.id !== linked.userId) {
          return false;
        }
      }

      if (!linked && user.email) {
        const emailOwner = await prisma.user.findUnique({
          where: { email: user.email },
          include: { accounts: true },
        });
        if (emailOwner?.accounts.some((item) => item.provider !== "google")) {
          return false;
        }
        if (emailOwner?.accounts.some((item) => item.provider === "google" && item.providerAccountId !== account.providerAccountId)) {
          return false;
        }
      }

      return true;
    },
    async jwt({ token, user }) {
      const userId = user?.id || token.sub;
      if (!userId) return token;
      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          role: true,
          username: true,
          onboardingComplete: true,
          deletedAt: true,
          name: true,
          image: true,
        },
      });
      if (!dbUser || dbUser.deletedAt) {
        token.invalid = true;
        return token;
      }
      token.sub = dbUser.id;
      token.role = dbUser.role;
      token.username = dbUser.username;
      token.onboardingComplete = dbUser.onboardingComplete;
      token.name = dbUser.name;
      token.picture = dbUser.image;
      token.invalid = false;
      return token;
    },
    async session({ session, token }) {
      if (token.invalid || !token.sub) {
        return { ...session, user: undefined as never };
      }
      session.user.id = token.sub;
      session.user.role = (token.role as "USER" | "MODERATOR" | "ADMIN") || "USER";
      session.user.username = (token.username as string | null) ?? null;
      session.user.onboardingComplete = Boolean(token.onboardingComplete);
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      if (!user.id) return;
      const existing = await prisma.user.findUnique({ where: { id: user.id } });
      if (!existing) return;
      if (!existing.username && user.email) {
        let username = slugFromEmail(user.email);
        let attempts = 0;
        while (attempts < 8) {
          const clash = await prisma.user.findUnique({ where: { username } });
          if (!clash) break;
          username = slugFromEmail(user.email);
          attempts += 1;
        }
        await prisma.user.update({
          where: { id: user.id },
          data: { username, role: "USER" },
        });
      }
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};

export function testLoginEnabled() {
  return process.env.AUTH_TEST_LOGIN === "true";
}
