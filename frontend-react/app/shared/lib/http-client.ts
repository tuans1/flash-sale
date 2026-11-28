import axios from "axios";

import { env } from "~/shared/config/env";
import { toApiError } from "~/shared/lib/api-error";

export const httpClient = axios.create({
  baseURL: env.API_URL,
  timeout: 15_000,
  headers: { Accept: "application/json" },
});

httpClient.interceptors.response.use(undefined, (error: unknown) =>
  Promise.reject(toApiError(error)),
);
