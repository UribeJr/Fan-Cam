import { json, jsonError } from "@/lib/http";
import { createRoom } from "@/lib/store";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      roomName?: string;
      hostName?: string;
    };

    return json(
      createRoom({
        roomName: body.roomName ?? "",
        hostName: body.hostName ?? ""
      }),
      201
    );
  } catch (error) {
    return jsonError(error);
  }
}
