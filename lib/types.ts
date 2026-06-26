export type ChallengeStatus = "open" | "closed";

export type Member = {
  name: string;
  joinedAt: string;
  isHost?: boolean;
};

export type Challenge = {
  id: string;
  prompt: string;
  startsAt: string;
  endsAt: string;
  durationSeconds: number;
};

export type Submission = {
  id: string;
  challengeId: string;
  memberName: string;
  imageDataUrl: string;
  caption: string;
  submittedAt: string;
};

export type TimelineItem = {
  challenge: Challenge;
  status: ChallengeStatus;
  submissions: Submission[];
};

export type Room = {
  code: string;
  name: string;
  hostName: string;
  hostKey: string;
  createdAt: string;
  members: Member[];
  challenges: Challenge[];
  submissions: Submission[];
};

export type PublicRoom = Omit<Room, "hostKey"> & {
  timeline: TimelineItem[];
  activeChallenge: Challenge | null;
};
