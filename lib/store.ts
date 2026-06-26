import {
  buildTimeline,
  createChallenge,
  getActiveChallenge,
  hasMemberSubmitted,
  isChallengeOpen
} from "./challenges";
import type { Member, PublicRoom, Room, Submission } from "./types";

type RoomStore = Map<string, Room>;

declare global {
  // eslint-disable-next-line no-var
  var __fanCamRooms: RoomStore | undefined;
}

const rooms = globalThis.__fanCamRooms ?? new Map<string, Room>();
globalThis.__fanCamRooms = rooms;

export class FanCamError extends Error {
  constructor(
    message: string,
    public readonly status = 400
  ) {
    super(message);
  }
}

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

export function createRoom({ roomName, hostName }: CreateRoomInput) {
  const cleanRoomName = cleanText(roomName, 48);
  const cleanHostName = cleanText(hostName, 32);

  if (!cleanRoomName) {
    throw new FanCamError("Give your room a name.");
  }

  if (!cleanHostName) {
    throw new FanCamError("Add your name before hosting.");
  }

  const now = new Date().toISOString();
  const room: Room = {
    code: createInviteCode(),
    name: cleanRoomName,
    hostName: cleanHostName,
    hostKey: crypto.randomUUID(),
    createdAt: now,
    members: [
      {
        name: cleanHostName,
        joinedAt: now,
        isHost: true
      }
    ],
    challenges: [],
    submissions: []
  };

  rooms.set(room.code, room);

  return {
    room: toPublicRoom(room),
    hostKey: room.hostKey
  };
}

export function joinRoom({ roomCode, memberName }: JoinRoomInput) {
  const room = getRoomOrThrow(roomCode);
  addMember(room, memberName);

  return toPublicRoom(room);
}

export function getRoomSnapshot(roomCode: string) {
  return toPublicRoom(getRoomOrThrow(roomCode));
}

export function startChallenge({ roomCode, hostKey, prompt }: StartChallengeInput) {
  const room = getRoomOrThrow(roomCode);

  if (room.hostKey !== hostKey) {
    throw new FanCamError("Only the host can start a challenge.", 403);
  }

  if (getActiveChallenge(room.challenges)) {
    throw new FanCamError("A challenge is already live.", 409);
  }

  const challenge = createChallenge(cleanText(prompt, 90));
  room.challenges.push(challenge);

  return toPublicRoom(room);
}

export function submitPhoto({
  roomCode,
  challengeId,
  memberName,
  imageDataUrl,
  caption = ""
}: SubmitPhotoInput) {
  const room = getRoomOrThrow(roomCode);
  const cleanMemberName = addMember(room, memberName).name;
  const challenge = room.challenges.find((item) => item.id === challengeId);

  if (!challenge) {
    throw new FanCamError("That challenge was not found.", 404);
  }

  if (!isChallengeOpen(challenge)) {
    throw new FanCamError("This challenge has closed.", 409);
  }

  if (hasMemberSubmitted(room.submissions, challengeId, cleanMemberName)) {
    throw new FanCamError("You already posted for this challenge.", 409);
  }

  if (!imageDataUrl.startsWith("data:image/")) {
    throw new FanCamError("Upload a photo captured from your camera.");
  }

  const submission: Submission = {
    id: crypto.randomUUID(),
    challengeId,
    memberName: cleanMemberName,
    imageDataUrl,
    caption: cleanText(caption, 120),
    submittedAt: new Date().toISOString()
  };

  room.submissions.push(submission);

  return toPublicRoom(room);
}

export function resetFanCamStoreForTests() {
  rooms.clear();
}

function getRoomOrThrow(roomCode: string) {
  const room = rooms.get(roomCode.trim().toUpperCase());

  if (!room) {
    throw new FanCamError("We could not find that room.", 404);
  }

  return room;
}

function addMember(room: Room, memberName: string): Member {
  const cleanMemberName = cleanText(memberName, 32);

  if (!cleanMemberName) {
    throw new FanCamError("Add your name before joining.");
  }

  const existingMember = room.members.find(
    (member) => member.name.toLowerCase() === cleanMemberName.toLowerCase()
  );

  if (existingMember) {
    return existingMember;
  }

  const member: Member = {
    name: cleanMemberName,
    joinedAt: new Date().toISOString()
  };
  room.members.push(member);

  return member;
}

function toPublicRoom(room: Room): PublicRoom {
  const { hostKey: _hostKey, ...publicRoom } = room;

  return {
    ...publicRoom,
    members: [...room.members],
    challenges: [...room.challenges],
    submissions: [...room.submissions],
    activeChallenge: getActiveChallenge(room.challenges),
    timeline: buildTimeline(room.challenges, room.submissions)
  };
}

function cleanText(value: string, maxLength: number) {
  return value.trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function createInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = Array.from({ length: 5 }, () =>
      alphabet[Math.floor(Math.random() * alphabet.length)]
    ).join("");

    if (!rooms.has(code)) {
      return code;
    }
  }

  throw new FanCamError("Could not create a room code. Please try again.", 500);
}
