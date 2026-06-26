import { json, jsonError } from "@/lib/http";
import { startChallenge } from "@/lib/repository";
import { getBearerToken } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{
    roomCode: string;
  }>;
};

export async function POST(request: Request, context: RouteContext) {
  try {
    const { roomCode } = await context.params;
    const body = (await request.json()) as {
      hostKey?: string;
      prompt?: string;
    };

    return json({
      room: await startChallenge(
        {
          roomCode,
          hostKey: body.hostKey ?? "",
          prompt: body.prompt ?? ""
        },
        {
          accessToken: getBearerToken(request)
        }
      )
    });
  } catch (error) {
    return jsonError(error);
  }
}
