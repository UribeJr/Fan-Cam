import {
  buildTimeline,
  createChallenge,
  getActiveChallenge,
  isChallengeOpen
} from "@/lib/challenges";
import { FanCamError } from "@/lib/store";
import type { Challenge, Member, PublicRoom, Room, Submission } from "@/lib/types";
import { SUPABASE_STORAGE_BUCKET } from "./config";
import { createSupabaseAdminClient, requireSupabaseUser } from "./server";

type CreateRoomInput = {
  roomName: string;
  hostName: string;
  accessToken?: string;
};

type JoinRoomInput = {
  roomCode: string;
  memberName: string;
  accessToken?: string;
};

type StartChallengeInput = {
  roomCode: string;
  hostKey: string;
  prompt: string;
  accessToken?: string;
};

type SubmitPhotoInput = {
  roomCode: string;
  challengeId: string;
  memberName: string;
  imageDataUrl: string;
  caption?: string;
  accessToken?: string;
};

type DbRoom = {
  id: string;
  code: string;
  name: string;
  host_id: string;
  created_at: string;
};

type DbMember = {
  room_id: string;
  user_id: string;
  display_name: string;
  role: "host" | "member";
  joined_at: string;
};

type DbChallenge = {
  id: string;
  room_id: string;
  prompt: string;
  starts_at: string;
  ends_at: string;
  duration_seconds: number;
};

type DbSubmission = {
  id: string;
  challenge_id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  storage_path: string;
  caption: string;
  submitted_at: string;
};

export async function createSupabaseRoom({
  roomName,
  hostName,
  accessToken
}: CreateRoomInput) {
  const user = await requireSupabaseUser(accessToken);
  const supabase = createSupabaseAdminClient();
  const cleanRoomName = cleanText(roomName, 64);
  const cleanHostName = cleanText(hostName || user.email || "Fan", 48);

  if (!cleanRoomName) {
    throw new FanCamError("Give your room a name.");
  }

  if (!cleanHostName) {
    throw new FanCamError("Add your name before hosting.");
  }

  await upsertProfile(user.id, cleanHostName);

  const code = await createInviteCode();
  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .insert({
      code,
      name: cleanRoomName,
      host_id: user.id
    })
    .select("id, code, name, host_id, created_at")
    .single<DbRoom>();

  if (roomError || !room) {
    throw new FanCamError("Could not create the room.", 500);
  }

  const { error: memberError } = await supabase.from("room_members").insert({
    room_id: room.id,
    user_id: user.id,
    display_name: cleanHostName,
    role: "host"
  });

  if (memberError) {
    throw new FanCamError("Could not add the host to the room.", 500);
  }

  return {
    room: await toPublicRoom(room, user.id),
    hostKey: `supabase:${room.id}`
  };
}

export async function joinSupabaseRoom({
  roomCode,
  memberName,
  accessToken
}: JoinRoomInput) {
  const user = await requireSupabaseUser(accessToken);
  const supabase = createSupabaseAdminClient();
  const cleanMemberName = cleanText(memberName || user.email || "Fan", 48);

  if (!cleanMemberName) {
    throw new FanCamError("Add your name before joining.");
  }

  const room = await getRoomByCode(roomCode);
  await upsertProfile(user.id, cleanMemberName);

  const { error } = await supabase.from("room_members").upsert(
    {
      room_id: room.id,
      user_id: user.id,
      display_name: cleanMemberName,
      role: room.host_id === user.id ? "host" : "member"
    },
    {
      onConflict: "room_id,user_id"
    }
  );

  if (error) {
    throw new FanCamError("Could not join that room.", 500);
  }

  return toPublicRoom(room, user.id);
}

export async function getSupabaseRoomSnapshot(roomCode: string, accessToken?: string) {
  const user = await requireSupabaseUser(accessToken);
  const room = await getRoomByCode(roomCode);
  await requireRoomMember(room.id, user.id);

  return toPublicRoom(room, user.id);
}

export async function startSupabaseChallenge({
  roomCode,
  prompt,
  accessToken
}: StartChallengeInput) {
  const user = await requireSupabaseUser(accessToken);
  const supabase = createSupabaseAdminClient();
  const room = await getRoomByCode(roomCode);
  await requireRoomHost(room.id, user.id);

  const { data: activeChallenges, error: activeError } = await supabase
    .from("challenges")
    .select("id")
    .eq("room_id", room.id)
    .gt("ends_at", new Date().toISOString())
    .limit(1);

  if (activeError) {
    throw new FanCamError("Could not check active challenges.", 500);
  }

  if (activeChallenges.length > 0) {
    throw new FanCamError("A challenge is already live.", 409);
  }

  const challenge = createChallenge(cleanText(prompt, 120));
  const { error } = await supabase.from("challenges").insert({
    id: challenge.id,
    room_id: room.id,
    prompt: challenge.prompt,
    starts_at: challenge.startsAt,
    ends_at: challenge.endsAt,
    duration_seconds: challenge.durationSeconds,
    created_by: user.id
  });

  if (error) {
    throw new FanCamError("Could not start the challenge.", 500);
  }

  return toPublicRoom(room, user.id);
}

export async function submitSupabasePhoto({
  roomCode,
  challengeId,
  memberName,
  imageDataUrl,
  caption = "",
  accessToken
}: SubmitPhotoInput) {
  const user = await requireSupabaseUser(accessToken);
  const supabase = createSupabaseAdminClient();
  const room = await getRoomByCode(roomCode);
  const member = await requireRoomMember(room.id, user.id);
  const cleanMemberName = cleanText(memberName || member.display_name, 48);
  const challenge = await getChallenge(room.id, challengeId);

  if (!isChallengeOpen(fromDbChallenge(challenge))) {
    throw new FanCamError("This challenge has closed.", 409);
  }

  const { data: existingSubmission, error: existingError } = await supabase
    .from("submissions")
    .select("id")
    .eq("challenge_id", challenge.id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (existingError) {
    throw new FanCamError("Could not check your submission.", 500);
  }

  if (existingSubmission) {
    throw new FanCamError("You already posted for this challenge.", 409);
  }

  const image = decodeDataUrl(imageDataUrl);
  const storagePath = `rooms/${room.id}/challenges/${challenge.id}/${user.id}-${crypto.randomUUID()}.${image.extension}`;
  const { error: uploadError } = await supabase.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .upload(storagePath, image.buffer, {
      contentType: image.contentType,
      upsert: false
    });

  if (uploadError) {
    throw new FanCamError("Could not upload your photo.", 500);
  }

  const { error: submissionError } = await supabase.from("submissions").insert({
    challenge_id: challenge.id,
    room_id: room.id,
    user_id: user.id,
    display_name: cleanMemberName,
    storage_path: storagePath,
    caption: cleanText(caption, 160)
  });

  if (submissionError) {
    await supabase.storage.from(SUPABASE_STORAGE_BUCKET).remove([storagePath]);
    throw new FanCamError("Could not post your photo.", 500);
  }

  return toPublicRoom(room, user.id);
}

async function toPublicRoom(room: DbRoom, viewerUserId: string): Promise<PublicRoom> {
  const supabase = createSupabaseAdminClient();
  const [{ data: members, error: membersError }, { data: challenges, error: challengesError }] =
    await Promise.all([
      supabase
        .from("room_members")
        .select("room_id, user_id, display_name, role, joined_at")
        .eq("room_id", room.id)
        .order("joined_at", { ascending: true })
        .returns<DbMember[]>(),
      supabase
        .from("challenges")
        .select("id, room_id, prompt, starts_at, ends_at, duration_seconds")
        .eq("room_id", room.id)
        .order("starts_at", { ascending: false })
        .returns<DbChallenge[]>()
    ]);

  if (membersError || challengesError || !members || !challenges) {
    throw new FanCamError("Could not load room details.", 500);
  }

  const { data: rawSubmissions, error: submissionsError } = await supabase
    .from("submissions")
    .select(
      "id, challenge_id, room_id, user_id, display_name, storage_path, caption, submitted_at"
    )
    .eq("room_id", room.id)
    .order("submitted_at", { ascending: true })
    .returns<DbSubmission[]>();

  if (submissionsError || !rawSubmissions) {
    throw new FanCamError("Could not load submissions.", 500);
  }

  const publicChallenges = challenges.map(fromDbChallenge);
  const visibleSubmissions = rawSubmissions.filter((submission) =>
    canViewerReadSubmission(submission, publicChallenges, rawSubmissions, viewerUserId)
  );
  const submissions = await Promise.all(visibleSubmissions.map(fromDbSubmission));
  const hostMember = members.find((member) => member.role === "host");
  const shapedRoom: Room = {
    code: room.code,
    name: room.name,
    hostName: hostMember?.display_name ?? "Host",
    hostKey: "",
    createdAt: room.created_at,
    members: members.map(fromDbMember),
    challenges: publicChallenges,
    submissions
  };
  const { hostKey: _hostKey, ...publicRoom } = shapedRoom;

  return {
    ...publicRoom,
    activeChallenge: getActiveChallenge(publicChallenges),
    timeline: buildTimeline(publicChallenges, submissions)
  };
}

async function upsertProfile(userId: string, displayName: string) {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("profiles").upsert(
    {
      id: userId,
      display_name: displayName,
      updated_at: new Date().toISOString()
    },
    {
      onConflict: "id"
    }
  );

  if (error) {
    throw new FanCamError("Could not save your profile.", 500);
  }
}

async function getRoomByCode(roomCode: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("rooms")
    .select("id, code, name, host_id, created_at")
    .eq("code", roomCode.trim().toUpperCase())
    .single<DbRoom>();

  if (error || !data) {
    throw new FanCamError("We could not find that room.", 404);
  }

  return data;
}

async function requireRoomMember(roomId: string, userId: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("room_members")
    .select("room_id, user_id, display_name, role, joined_at")
    .eq("room_id", roomId)
    .eq("user_id", userId)
    .single<DbMember>();

  if (error || !data) {
    throw new FanCamError("Join this room before viewing it.", 403);
  }

  return data;
}

async function requireRoomHost(roomId: string, userId: string) {
  const member = await requireRoomMember(roomId, userId);

  if (member.role !== "host") {
    throw new FanCamError("Only the host can start a challenge.", 403);
  }

  return member;
}

async function getChallenge(roomId: string, challengeId: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("challenges")
    .select("id, room_id, prompt, starts_at, ends_at, duration_seconds")
    .eq("room_id", roomId)
    .eq("id", challengeId)
    .single<DbChallenge>();

  if (error || !data) {
    throw new FanCamError("That challenge was not found.", 404);
  }

  return data;
}

async function createInviteCode() {
  const supabase = createSupabaseAdminClient();
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  for (let attempt = 0; attempt < 30; attempt += 1) {
    const code = Array.from({ length: 5 }, () =>
      alphabet[Math.floor(Math.random() * alphabet.length)]
    ).join("");
    const { data, error } = await supabase
      .from("rooms")
      .select("id")
      .eq("code", code)
      .maybeSingle();

    if (error) {
      throw new FanCamError("Could not create a room code. Please try again.", 500);
    }

    if (!data) {
      return code;
    }
  }

  throw new FanCamError("Could not create a room code. Please try again.", 500);
}

function fromDbMember(member: DbMember): Member {
  return {
    name: member.display_name,
    joinedAt: member.joined_at,
    isHost: member.role === "host"
  };
}

function fromDbChallenge(challenge: DbChallenge): Challenge {
  return {
    id: challenge.id,
    prompt: challenge.prompt,
    startsAt: challenge.starts_at,
    endsAt: challenge.ends_at,
    durationSeconds: challenge.duration_seconds
  };
}

async function fromDbSubmission(submission: DbSubmission): Promise<Submission> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .createSignedUrl(submission.storage_path, 60 * 10);

  if (error || !data?.signedUrl) {
    throw new FanCamError("Could not load a submission photo.", 500);
  }

  return {
    id: submission.id,
    challengeId: submission.challenge_id,
    memberName: submission.display_name,
    imageDataUrl: data.signedUrl,
    caption: submission.caption,
    submittedAt: submission.submitted_at
  };
}

function canViewerReadSubmission(
  submission: DbSubmission,
  challenges: Challenge[],
  allSubmissions: DbSubmission[],
  viewerUserId: string
) {
  const challenge = challenges.find((item) => item.id === submission.challenge_id);

  if (!challenge) {
    return false;
  }

  return (
    !isChallengeOpen(challenge) ||
    allSubmissions.some(
      (item) => item.challenge_id === challenge.id && item.user_id === viewerUserId
    )
  );
}

function decodeDataUrl(dataUrl: string) {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);

  if (!match) {
    throw new FanCamError("Upload a JPG, PNG, or WebP photo.");
  }

  const [, contentType, payload] = match;
  const extension =
    contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
  const buffer = Buffer.from(payload, "base64");

  if (buffer.byteLength > 5 * 1024 * 1024) {
    throw new FanCamError("Keep photos under 5 MB.");
  }

  return {
    contentType,
    extension,
    buffer
  };
}

function cleanText(value: string, maxLength: number) {
  return value.trim().replace(/\s+/g, " ").slice(0, maxLength);
}
