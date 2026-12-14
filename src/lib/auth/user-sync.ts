import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeEmail } from "@/lib/security/passwords";
import { USERNAME_MAX, USERNAME_MIN, UsernameSchema } from "@/lib/security/usernames";
import { isDemoMode } from "@/lib/demo-mode";
import { SEED_SAMPLE_EVIDENCE_IDS } from "@/lib/seed-sample-ids";
import { invalidateSessionVersionCache } from "@/lib/security/auth-request";

type UserDb = Pick<PrismaClient, "user">;

export function buildUsernameBase(seed: string): string {
  const localPart = seed.includes("@") ? seed.split("@")[0] ?? "" : seed;
  let cleaned = localPart
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "");

  if (!cleaned) {
    cleaned = "user";
  }
  if (!/^[a-z]/.test(cleaned)) {
    cleaned = `u_${cleaned}`;
  }
  if (cleaned.length < USERNAME_MIN) {
    cleaned = `${cleaned}_rf`.slice(0, USERNAME_MAX);
  }
  if (cleaned.length < USERNAME_MIN) {
    cleaned = "user_rf";
  }
  return cleaned.slice(0, USERNAME_MAX);
}

export async function generateUniqueUsername(
  seed: string,
  db: UserDb = prisma
): Promise<string> {
  const base = buildUsernameBase(seed);

  for (let attempt = 0; attempt < 10; attempt++) {
    const suffix = attempt === 0 ? "" : `_${crypto.randomUUID().replace(/-/g, "").slice(0, 5)}`;
    const maxBaseLen = Math.max(USERNAME_MIN, USERNAME_MAX - suffix.length);
    const candidateRaw = `${base.slice(0, maxBaseLen)}${suffix}`;
    const parsed = UsernameSchema.safeParse(candidateRaw);
    const candidate = parsed.success ? parsed.data : `u_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;

    const existing = await db.user.findUnique({
      where: { username: candidate },
      select: { id: true },
    });
    if (!existing) {
      return candidate;
    }
  }

  return `u_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
}

export async function ensureLegacyUserForAuthUser(authUser: {
  id: string;
  email: string;
  name?: string | null;
}): Promise<{ id: string; email: string; username: string }> {
  const email = normalizeEmail(authUser.email);

  const existingById = await prisma.user.findUnique({
    where: { id: authUser.id },
    select: { id: true, email: true, username: true },
  });
  if (existingById) return existingById;

  const existingByEmail = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, username: true },
  });
  if (existingByEmail) return existingByEmail;

  try {
    return await prisma.$transaction(async (tx) => {
      const priorUserCount = await tx.user.count();
      const seed = authUser.name?.trim() || email.split("@")[0] || "user";
      const username = await generateUniqueUsername(seed, tx);
      const created = await tx.user.create({
        data: {
          id: authUser.id,
          email,
          username,
          passwordHash: "better-auth-managed",
        },
        select: { id: true, email: true, username: true },
      });

      if (priorUserCount === 0 && !process.env.VERCEL && !isDemoMode()) {
        await tx.evidenceItem.updateMany({
          where: {
            userId: null,
            id: { in: [...SEED_SAMPLE_EVIDENCE_IDS] },
          },
          data: { userId: created.id },
        });
      }

      return created;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const retry = await prisma.user.findFirst({
        where: { OR: [{ id: authUser.id }, { email }] },
        select: { id: true, email: true, username: true },
      });
      if (retry) return retry;
    }
    throw err;
  }
}

export async function ensureAuthUserForLegacyUser(user: {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
}): Promise<{ id: string; email: string }> {
  const email = normalizeEmail(user.email);

  let authUser =
    (await prisma.authUser.findUnique({
      where: { id: user.id },
      select: { id: true, email: true },
    })) ??
    (await prisma.authUser.findUnique({
      where: { email },
      select: { id: true, email: true },
    }));

  if (!authUser) {
    try {
      authUser = await prisma.authUser.create({
        data: {
          id: user.id,
          email,
          name: user.username,
          emailVerified: false,
        },
        select: { id: true, email: true },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        authUser = await prisma.authUser.findFirst({
          where: { OR: [{ id: user.id }, { email }] },
          select: { id: true, email: true },
        });
      } else {
        throw err;
      }
    }
  }

  if (!authUser) {
    throw new Error("Unable to mirror AuthUser for legacy User");
  }

  if (user.passwordHash.startsWith("scrypt:")) {
    const existingCred = await prisma.account.findFirst({
      where: { userId: authUser.id, providerId: "credential" },
      select: { id: true, password: true },
    });

    if (!existingCred) {
      await prisma.account.create({
        data: {
          id: crypto.randomUUID(),
          accountId: authUser.id,
          providerId: "credential",
          userId: authUser.id,
          password: user.passwordHash,
        },
      });
    } else if (!existingCred.password) {
      await prisma.account.update({
        where: { id: existingCred.id },
        data: { password: user.passwordHash },
      });
    }
  }

  return authUser;
}

export async function syncPasswordChangeToLegacyUser(
  userId: string,
  newScryptHash: string
): Promise<void> {
  await prisma.user
    .update({
      where: { id: userId },
      data: {
        passwordHash: newScryptHash,
        sessionVersion: { increment: 1 },
      },
    })
    .catch(() => undefined);
  invalidateSessionVersionCache(userId);
}
