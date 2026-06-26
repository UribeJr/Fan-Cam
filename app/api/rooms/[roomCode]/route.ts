import { json, jsonError } from "@/lib/http";
import { getRoomSnapshot, joinRoom } from "@/lib/store";

type RouteContext = {
  params: Promise<{
    roomCode: string;
  }>;
};

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { roomCode } = await context.params;

    return json({ room: getRoomSnapshot(roomCode) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { roomCode } = await context.params;
    const body = (await request.json()) as {
      memberName?: string;
    };

    return json({
      room: joinRoom({
        roomCode,
        memberName: body.memberName ?? ""
      })
    });
  } catch (error) {
    return jsonError(error);
  }
}
