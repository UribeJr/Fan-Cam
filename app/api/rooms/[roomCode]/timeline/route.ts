import { json, jsonError } from "@/lib/http";
import { getRoomSnapshot } from "@/lib/store";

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
