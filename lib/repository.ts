import * as memoryStore from "@/lib/store";
import { isSupabaseServerConfigured } from "@/lib/supabase/config";
import {
  createSupabaseRoom,
  getSupabaseRoomSnapshot,
  joinSupabaseRoom,
  startSupabaseChallenge,
  submitSupabasePhoto
} from "@/lib/supabase/repository";

type RequestContext = {
  accessToken?: string;
};

type CreateRoomInput = {
  roomName: string;
  hostName: string;
};

type JoinRoomInput = {
  roomCode: string;
  memberName: string;
};

type StartChallengeInput = {
  roomCode: string;
  hostKey: string;
  prompt: string;
};

type SubmitPhotoInput = {
  roomCode: string;
  challengeId: string;
  memberName: string;
  imageDataUrl: string;
  caption?: string;
};

export function isProductionRepositoryEnabled() {
  return isSupabaseServerConfigured();
}

export async function createRoom(input: CreateRoomInput, context: RequestContext = {}) {
  if (isProductionRepositoryEnabled()) {
    return createSupabaseRoom({ ...input, accessToken: context.accessToken });
  }

  return memoryStore.createRoom(input);
}

export async function joinRoom(input: JoinRoomInput, context: RequestContext = {}) {
  if (isProductionRepositoryEnabled()) {
    return joinSupabaseRoom({ ...input, accessToken: context.accessToken });
  }

  return memoryStore.joinRoom(input);
}

export async function getRoomSnapshot(roomCode: string, context: RequestContext = {}) {
  if (isProductionRepositoryEnabled()) {
    return getSupabaseRoomSnapshot(roomCode, context.accessToken);
  }

  return memoryStore.getRoomSnapshot(roomCode);
}

export async function startChallenge(
  input: StartChallengeInput,
  context: RequestContext = {}
) {
  if (isProductionRepositoryEnabled()) {
    return startSupabaseChallenge({ ...input, accessToken: context.accessToken });
  }

  return memoryStore.startChallenge(input);
}

export async function submitPhoto(input: SubmitPhotoInput, context: RequestContext = {}) {
  if (isProductionRepositoryEnabled()) {
    return submitSupabasePhoto({ ...input, accessToken: context.accessToken });
  }

  return memoryStore.submitPhoto(input);
}
