import { json, jsonError } from "@/lib/http";
import { getRoomSnapshot, joinRoom } from "@/lib/repository";
import { getBearerToken } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{
    roomCode: string;
  }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const { roomCode } = await context.params;

    return json({
      room: await getRoomSnapshot(roomCode, {
        accessToken: getBearerToken(request)
      })
    });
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
      room: await joinRoom(
        {
          roomCode,
          memberName: body.memberName ?? ""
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
