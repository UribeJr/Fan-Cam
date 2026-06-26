import { FanCamError } from "./store";

export function json<T>(data: T, status = 200) {
  return Response.json(data, { status });
}

export function jsonError(error: unknown) {
  if (error instanceof FanCamError) {
    return json({ error: error.message }, error.status);
  }

  console.error(error);
  return json({ error: "Something went wrong. Please try again." }, 500);
}
