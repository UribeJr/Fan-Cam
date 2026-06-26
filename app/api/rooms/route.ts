import { json, jsonError } from "@/lib/http";
import { createRoom } from "@/lib/repository";
import { getBearerToken } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      roomName?: string;
      hostName?: string;
    };

    return json(
      await createRoom(
        {
          roomName: body.roomName ?? "",
          hostName: body.hostName ?? ""
        },
        {
          accessToken: getBearerToken(request)
        }
      ),
      201
    );
  } catch (error) {
    return jsonError(error);
  }
}
