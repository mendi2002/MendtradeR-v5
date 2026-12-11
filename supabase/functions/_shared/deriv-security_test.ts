import {
  corsHeadersFor,
  isAllowedOrigin,
  isDemoAccountType,
  isValidDemoWebSocketUrl,
  parseAllowedOrigins,
} from "./deriv-security.ts";

Deno.test("uses the approved MendtradeR origins by default", () => {
  const origins = parseAllowedOrigins();
  if (!origins.has("https://mendtrader-v6-integration-test.onrender.com")) {
    throw new Error("Integration origin missing from default allowlist");
  }
  if (origins.has("https://attacker.example")) {
    throw new Error("Unexpected origin in default allowlist");
  }
});

Deno.test("accepts only exact HTTPS origins from configuration", () => {
  const origins = parseAllowedOrigins(
    "https://app.example.com, http://insecure.example.com, https://app.example.com/path, *, not-a-url",
  );
  if (!origins.has("https://app.example.com")) {
    throw new Error("Valid HTTPS origin was rejected");
  }
  if (origins.size !== 1) {
    throw new Error("Invalid or wildcard origins must be ignored");
  }
});

Deno.test("does not allow lookalike or unlisted origins", () => {
  const origins = parseAllowedOrigins("https://app.example.com");
  if (isAllowedOrigin("https://app.example.com.evil.test", origins)) {
    throw new Error("Lookalike origin was accepted");
  }
  if (isAllowedOrigin("https://other.example.com", origins)) {
    throw new Error("Unlisted origin was accepted");
  }
});

Deno.test("adds ACAO only for an approved origin", () => {
  const origins = parseAllowedOrigins("https://app.example.com");
  const allowed = corsHeadersFor("https://app.example.com", origins);
  const denied = corsHeadersFor("https://attacker.example", origins);
  if (allowed["Access-Control-Allow-Origin"] !== "https://app.example.com") {
    throw new Error("Approved origin did not receive ACAO");
  }
  if ("Access-Control-Allow-Origin" in denied) {
    throw new Error("Unapproved origin received ACAO");
  }
});

Deno.test("accepts only an explicit DEMO account type", () => {
  if (!isDemoAccountType("demo") || !isDemoAccountType("DEMO")) {
    throw new Error("Valid DEMO account type was rejected");
  }
  if (isDemoAccountType("real") || isDemoAccountType("virtual") || isDemoAccountType("")) {
    throw new Error("Non-DEMO account type was accepted");
  }
});

Deno.test("accepts only the exact Deriv DEMO WebSocket endpoint with OTP", () => {
  const valid = "wss://api.derivws.com/trading/v1/options/ws/demo?otp=one-time-token";
  if (!isValidDemoWebSocketUrl(valid)) {
    throw new Error("Valid DEMO WebSocket URL was rejected");
  }
  const invalid = [
    "wss://api.derivws.com/trading/v1/options/ws/real?otp=x",
    "wss://api.derivws.com.evil.test/trading/v1/options/ws/demo?otp=x",
    "wss://api.derivws.com/trading/v1/options/ws/demo.evil?otp=x",
    "wss://api.derivws.com/trading/v1/options/ws/demo",
    "https://api.derivws.com/trading/v1/options/ws/demo?otp=x",
  ];
  if (invalid.some((url) => isValidDemoWebSocketUrl(url))) {
    throw new Error("Invalid or non-DEMO WebSocket URL was accepted");
  }
});
