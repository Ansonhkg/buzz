/**
 * Local Google-shaped SSO via buzz-sso-server + vercel-labs/emulate.
 *
 * Feature-gated: only active when `VITE_BUZZ_SSO_GOOGLE=1`.
 * Does not talk to real Google Cloud unless you point env at production.
 */

import { openUrl } from "@tauri-apps/plugin-opener";

import { invokeTauri, signRelayEvent } from "@/shared/api/tauri";
import { getIdentity } from "@/shared/api/tauriIdentity";

const KIND_SSO_BIND = 24250;

export type GoogleSsoConfig = {
  /** buzz-sso-server base URL, e.g. http://127.0.0.1:8799 */
  ssoServerUrl: string;
  /** emulate Google (or real) issuer base, e.g. http://localhost:4002 */
  googleIssuerUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  loopbackPort: number;
};

export function isGoogleSsoEnabled(): boolean {
  return import.meta.env.VITE_BUZZ_SSO_GOOGLE === "1";
}

export function readGoogleSsoConfig(): GoogleSsoConfig {
  const loopbackPort = Number(
    import.meta.env.VITE_BUZZ_SSO_LOOPBACK_PORT ?? "8765",
  );
  return {
    ssoServerUrl: (
      import.meta.env.VITE_BUZZ_SSO_SERVER_URL ?? "http://127.0.0.1:8799"
    ).replace(/\/$/, ""),
    googleIssuerUrl: (
      import.meta.env.VITE_EMULATE_GOOGLE_URL ?? "http://localhost:4002"
    ).replace(/\/$/, ""),
    clientId:
      import.meta.env.VITE_GOOGLE_CLIENT_ID ??
      "buzz-sso-poc.apps.googleusercontent.com",
    clientSecret:
      import.meta.env.VITE_GOOGLE_CLIENT_SECRET ?? "buzz-sso-poc-secret",
    redirectUri:
      import.meta.env.VITE_GOOGLE_REDIRECT_URI ??
      `http://127.0.0.1:${loopbackPort}/callback`,
    loopbackPort: Number.isFinite(loopbackPort) ? loopbackPort : 8765,
  };
}

type VerifyResponse = {
  bind_ticket: string;
  challenge: string;
  subject: string;
  email?: string | null;
  community_id: string;
  expires_at_unix: number;
};

type BindResponse = {
  ok: boolean;
  pubkey: string;
  subject: string;
};

function randomState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Full machine-onboarding Google path:
 * 1. Ensure local Nostr identity exists (getIdentity creates one if needed)
 * 2. Browser OAuth against emulate / Google
 * 3. Exchange code → id_token
 * 4. SSO verify + signed bind + store link
 * 5. Return identity pubkey for the rest of onboarding
 */
export async function continueWithGoogleSso(
  config: GoogleSsoConfig = readGoogleSsoConfig(),
): Promise<{ pubkey: string; subject: string; email?: string }> {
  // Ensure signing keys exist in the keyring before bind.
  const identity = await getIdentity();

  const state = randomState();
  const authUrl = new URL(`${config.googleIssuerUrl}/o/oauth2/v2/auth`);
  authUrl.searchParams.set("client_id", config.clientId);
  authUrl.searchParams.set("redirect_uri", config.redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);

  // Start loopback *before* opening the browser so we don't race the redirect.
  const loopbackPromise = invokeTauri<{ code: string; state?: string }>(
    "oauth_loopback_await",
    {
      port: config.loopbackPort,
      expectedState: state,
      timeoutSecs: 180,
    },
  );

  await openUrl(authUrl.toString());

  const { code } = await loopbackPromise;

  const tokenBody = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });

  const tokenRes = await fetch(`${config.googleIssuerUrl}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenBody.toString(),
  });
  if (!tokenRes.ok) {
    const text = await tokenRes.text();
    throw new Error(`Token exchange failed (${tokenRes.status}): ${text}`);
  }
  const tokenJson = (await tokenRes.json()) as { id_token?: string };
  const idToken = tokenJson.id_token;
  if (!idToken) {
    throw new Error("Token response missing id_token");
  }

  const verifyRes = await fetch(`${config.ssoServerUrl}/auth/oidc/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id_token: idToken }),
  });
  if (!verifyRes.ok) {
    const text = await verifyRes.text();
    throw new Error(`SSO verify failed (${verifyRes.status}): ${text}`);
  }
  const verify = (await verifyRes.json()) as VerifyResponse;

  const event = await signRelayEvent({
    kind: KIND_SSO_BIND,
    content: "",
    tags: [
      ["ticket", verify.bind_ticket],
      ["challenge", verify.challenge],
      ["provider", "oidc"],
      ["sub", verify.subject],
      ["community", verify.community_id],
    ],
  });

  const bindRes = await fetch(`${config.ssoServerUrl}/auth/oidc/bind`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bind_ticket: verify.bind_ticket,
      event,
    }),
  });
  if (!bindRes.ok) {
    const text = await bindRes.text();
    throw new Error(`SSO bind failed (${bindRes.status}): ${text}`);
  }
  const bind = (await bindRes.json()) as BindResponse;
  if (!bind.ok) {
    throw new Error("SSO bind returned ok=false");
  }
  if (bind.pubkey !== identity.pubkey) {
    throw new Error(
      `Bind pubkey mismatch: server ${bind.pubkey} vs local ${identity.pubkey}`,
    );
  }

  return {
    pubkey: identity.pubkey,
    subject: bind.subject,
    email: verify.email ?? undefined,
  };
}
