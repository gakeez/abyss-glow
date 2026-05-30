import type { NextAuthOptions } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { getToken } from "next-auth/jwt";
import GoogleProvider from "next-auth/providers/google";
import type { NextRequest } from "next/server";

type AescaToken = JWT & {
  googleSub?: string;
};

export type AuthenticatedIdentity = {
  googleSub: string;
  email?: string | null;
  name?: string | null;
  image?: string | null;
};

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.AUTH_GOOGLE_ID ?? "",
      clientSecret: process.env.AUTH_GOOGLE_SECRET ?? "",
    }),
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, account }) {
      const nextToken = token as AescaToken;

      if (account?.provider === "google" && account.providerAccountId) {
        nextToken.googleSub = account.providerAccountId;
      }

      return nextToken;
    },
  },
};

export async function getCurrentIdentity(
  request: NextRequest,
): Promise<AuthenticatedIdentity | null> {
  const token = (await getToken({
    req: request,
    secret: process.env.AUTH_SECRET,
  })) as AescaToken | null;

  if (!token?.googleSub) {
    return null;
  }

  return {
    googleSub: token.googleSub,
    email: token.email,
    name: token.name,
    image: token.picture,
  };
}
