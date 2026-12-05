import { isDemoMode } from "@/lib/demo-mode";
import { isAuthEmailAvailable, isEmailDeliveryConfigured } from "@/lib/email/send-auth-email";

export type SocialProviderId = "google" | "github" | "linkedin";

export interface PublicAuthCapabilities {
  demoMode: boolean;
  signupEnabled: boolean;
  providers: Record<SocialProviderId, boolean>;
  emailDelivery: boolean;
  passwordResetEnabled: boolean;
  magicLinkEnabled: boolean;
}

function hasOAuthPair(idEnv: string | undefined, secretEnv: string | undefined): boolean {
  return Boolean(idEnv?.trim() && secretEnv?.trim());
}

export function getConfiguredSocialProviders(): Record<SocialProviderId, boolean> {
  return {
    google: hasOAuthPair(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET),
    github: hasOAuthPair(process.env.GITHUB_CLIENT_ID, process.env.GITHUB_CLIENT_SECRET),
    linkedin: hasOAuthPair(process.env.LINKEDIN_CLIENT_ID, process.env.LINKEDIN_CLIENT_SECRET),
  };
}

export function getPublicAuthCapabilities(): PublicAuthCapabilities {
  const demo = isDemoMode();
  const emailAvailable = !demo && isAuthEmailAvailable();
  return {
    demoMode: demo,
    signupEnabled: !demo,
    providers: demo
      ? { google: false, github: false, linkedin: false }
      : getConfiguredSocialProviders(),
    emailDelivery: !demo && isEmailDeliveryConfigured(),
    passwordResetEnabled: emailAvailable,
    magicLinkEnabled: emailAvailable,
  };
}
