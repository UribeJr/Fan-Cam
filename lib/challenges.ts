import type { Challenge, ChallengeStatus, Submission, TimelineItem } from "./types";

export const CHALLENGE_DURATION_SECONDS = 120;

export function getChallengeStatus(
  challenge: Pick<Challenge, "endsAt">,
  now = new Date()
): ChallengeStatus {
  return new Date(challenge.endsAt).getTime() > now.getTime() ? "open" : "closed";
}

export function isChallengeOpen(challenge: Pick<Challenge, "endsAt">, now = new Date()) {
  return getChallengeStatus(challenge, now) === "open";
}

export function createChallenge(prompt: string, now = new Date()): Challenge {
  const startsAt = now;
  const endsAt = new Date(now.getTime() + CHALLENGE_DURATION_SECONDS * 1000);

  return {
    id: crypto.randomUUID(),
    prompt: prompt.trim() || "Capture the moment right now",
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    durationSeconds: CHALLENGE_DURATION_SECONDS
  };
}

export function getActiveChallenge(challenges: Challenge[], now = new Date()) {
  return (
    [...challenges]
      .reverse()
      .find((challenge) => isChallengeOpen(challenge, now)) ?? null
  );
}

export function buildTimeline(
  challenges: Challenge[],
  submissions: Submission[],
  now = new Date()
): TimelineItem[] {
  return [...challenges]
    .sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime())
    .map((challenge) => ({
      challenge,
      status: getChallengeStatus(challenge, now),
      submissions: submissions
        .filter((submission) => submission.challengeId === challenge.id)
        .sort(
          (a, b) =>
            new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime()
        )
    }));
}

export function hasMemberSubmitted(
  submissions: Submission[],
  challengeId: string,
  memberName: string
) {
  return submissions.some(
    (submission) =>
      submission.challengeId === challengeId &&
      submission.memberName.toLowerCase() === memberName.trim().toLowerCase()
  );
}
