import { json, jsonError } from "@/lib/http";
import { startChallenge } from "@/lib/store";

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
      room: startChallenge({
        roomCode,
        hostKey: body.hostKey ?? "",
        prompt: body.prompt ?? ""
      })
    });
  } catch (error) {
    return jsonError(error);
  }
}
