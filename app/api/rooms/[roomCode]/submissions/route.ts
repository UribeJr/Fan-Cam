import { json, jsonError } from "@/lib/http";
import { submitPhoto } from "@/lib/store";

type RouteContext = {
  params: Promise<{
    roomCode: string;
  }>;
};

export async function POST(request: Request, context: RouteContext) {
  try {
    const { roomCode } = await context.params;
    const body = (await request.json()) as {
      challengeId?: string;
      memberName?: string;
      imageDataUrl?: string;
      caption?: string;
    };

    return json({
      room: submitPhoto({
        roomCode,
        challengeId: body.challengeId ?? "",
        memberName: body.memberName ?? "",
        imageDataUrl: body.imageDataUrl ?? "",
        caption: body.caption ?? ""
      })
    });
  } catch (error) {
    return jsonError(error);
  }
}
