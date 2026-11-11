import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sendOtp, verifyOtp } from "./otp.server";

export const requestSignupOtp = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ email: z.string().email() }).parse(data))
  .handler(async ({ data }) => {
    return sendOtp(data.email, "signup");
  });

export const validateSignupOtp = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ email: z.string().email(), otp: z.string().min(6).max(6) }).parse(data))
  .handler(async ({ data }) => {
    return verifyOtp(data.email, data.otp, "signup");
  });
