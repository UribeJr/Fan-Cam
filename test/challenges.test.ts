import { describe, expect, it, beforeEach } from "vitest";
import {
  buildTimeline,
  CHALLENGE_DURATION_SECONDS,
  createChallenge,
  getChallengeStatus,
  hasMemberSubmitted
} from "@/lib/challenges";
import {
  FanCamError,
  createRoom,
  resetFanCamStoreForTests,
  startChallenge,
  submitPhoto
} from "@/lib/store";
import type { Submission } from "@/lib/types";

describe("challenge lifecycle", () => {
  beforeEach(() => {
    resetFanCamStoreForTests();
  });

  it("creates two-minute challenges", () => {
    const now = new Date("2026-06-26T15:52:00.000Z");
    const challenge = createChallenge("Show your section", now);

    expect(challenge.durationSeconds).toBe(CHALLENGE_DURATION_SECONDS);
    expect(new Date(challenge.endsAt).getTime() - new Date(challenge.startsAt).getTime()).toBe(
      120_000
    );
    expect(getChallengeStatus(challenge, new Date("2026-06-26T15:53:00.000Z"))).toBe("open");
    expect(getChallengeStatus(challenge, new Date("2026-06-26T15:54:01.000Z"))).toBe(
      "closed"
    );
  });

  it("builds newest-first challenge timelines", () => {
    const first = createChallenge("First", new Date("2026-06-26T15:00:00.000Z"));
    const second = createChallenge("Second", new Date("2026-06-26T16:00:00.000Z"));
    const submissions: Submission[] = [
      {
        id: "sub-1",
        challengeId: first.id,
        memberName: "Maya",
        imageDataUrl: "data:image/jpeg;base64,one",
        caption: "",
        submittedAt: "2026-06-26T15:00:10.000Z"
      }
    ];

    const timeline = buildTimeline(
      [first, second],
      submissions,
      new Date("2026-06-26T15:59:00.000Z")
    );

    expect(timeline.map((item) => item.challenge.prompt)).toEqual(["Second", "First"]);
    expect(timeline[1]?.submissions).toHaveLength(1);
  });

  it("matches submissions by member and challenge", () => {
    const submissions: Submission[] = [
      {
        id: "sub-1",
        challengeId: "challenge-1",
        memberName: "Jay",
        imageDataUrl: "data:image/jpeg;base64,one",
        caption: "",
        submittedAt: "2026-06-26T15:00:10.000Z"
      }
    ];

    expect(hasMemberSubmitted(submissions, "challenge-1", " jay ")).toBe(true);
    expect(hasMemberSubmitted(submissions, "challenge-2", "Jay")).toBe(false);
  });
});

describe("room store MVP rules", () => {
  beforeEach(() => {
    resetFanCamStoreForTests();
  });

  it("allows only hosts to start challenges", () => {
    const { room } = createRoom({ roomName: "Finals Crew", hostName: "Maya" });

    expect(() =>
      startChallenge({
        roomCode: room.code,
        hostKey: "wrong-key",
        prompt: "Show the celebration"
      })
    ).toThrow(FanCamError);
  });

  it("prevents duplicate posts for the same member and challenge", () => {
    const { room, hostKey } = createRoom({ roomName: "Finals Crew", hostName: "Maya" });
    const withChallenge = startChallenge({
      roomCode: room.code,
      hostKey,
      prompt: "Show the celebration"
    });
    const challengeId = withChallenge.activeChallenge?.id ?? "";

    submitPhoto({
      roomCode: room.code,
      challengeId,
      memberName: "Maya",
      imageDataUrl: "data:image/jpeg;base64,one"
    });

    expect(() =>
      submitPhoto({
        roomCode: room.code,
        challengeId,
        memberName: "maya",
        imageDataUrl: "data:image/jpeg;base64,two"
      })
    ).toThrow("You already posted for this challenge.");
  });
});
