"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session as SupabaseAuthSession } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { Challenge, PublicRoom, Submission, TimelineItem } from "@/lib/types";

type Session = {
  roomCode: string;
  memberName: string;
  hostKey?: string;
};

type RoomResponse = {
  room: PublicRoom;
};

type CreateRoomResponse = RoomResponse & {
  hostKey: string;
};

const SESSION_KEY = "fan-cam-session-v1";
const PROMPTS = [
  "Show the loudest fan in your section",
  "Capture the best game-day fit",
  "Prove where the watch party is peaking",
  "Find the wildest celebration face",
  "Show your view right this second"
];

export function FanCamApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [name, setName] = useState("");
  const [roomName, setRoomName] = useState("Saturday Crew");
  const [joinCode, setJoinCode] = useState("");
  const [prompt, setPrompt] = useState(PROMPTS[0]);
  const [caption, setCaption] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authSession, setAuthSession] = useState<SupabaseAuthSession | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const isSupabaseReady = Boolean(supabase);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const refreshRoom = useCallback(async (nextSession: Session, options?: { quiet?: boolean }) => {
    try {
      const data = await requestJson<RoomResponse>(
        `/api/rooms/${encodeURIComponent(nextSession.roomCode)}`
      );
      setRoom(data.room);
      if (!options?.quiet) {
        setError("");
      }
    } catch (requestError) {
      if (!options?.quiet) {
        setError(getErrorMessage(requestError));
      }
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    void supabase.auth.getSession().then(({ data }) => {
      setAuthSession(data.session);
      const email = data.session?.user.email;

      if (email) {
        setAuthEmail(email);
      }
    });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setAuthSession(nextSession);

      if (nextSession?.user.email) {
        setAuthEmail(nextSession.user.email);
      }
    });

    return () => subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    const savedSession = window.localStorage.getItem(SESSION_KEY);

    if (!savedSession) {
      return;
    }

    const parsedSession = JSON.parse(savedSession) as Session;
    const hydrationTimer = window.setTimeout(() => {
      setSession(parsedSession);
      setName(parsedSession.memberName);
      setJoinCode(parsedSession.roomCode);
      void refreshRoom(parsedSession);
    }, 0);

    return () => window.clearTimeout(hydrationTimer);
  }, [refreshRoom]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!session) {
      return;
    }

    const timer = window.setInterval(() => {
      void refreshRoom(session, { quiet: true });
    }, 3000);

    return () => window.clearInterval(timer);
  }, [refreshRoom, session]);

  useEffect(() => {
    if (!supabase || !session) {
      return;
    }

    const channel = supabase
      .channel(`fan-cam-room-${session.roomCode}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "challenges"
        },
        () => void refreshRoom(session, { quiet: true })
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "submissions"
        },
        () => void refreshRoom(session, { quiet: true })
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "room_members"
        },
        () => void refreshRoom(session, { quiet: true })
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [refreshRoom, session, supabase]);

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const activeChallenge = room?.activeChallenge ?? null;
  const hasPostedForActiveChallenge =
    Boolean(activeChallenge) &&
    Boolean(
      room?.submissions.some((submission) =>
        isSubmissionByMember(submission, activeChallenge?.id ?? "", session?.memberName ?? "")
      )
    );
  const secondsLeft = activeChallenge
    ? Math.max(0, Math.ceil((new Date(activeChallenge.endsAt).getTime() - now) / 1000))
    : 0;

  async function handleCreateRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSupabaseReady && !authSession) {
      setError("Sign in before creating a production room.");
      return;
    }

    setIsBusy(true);
    setError("");
    setNotice("");

    try {
      const data = await requestJson<CreateRoomResponse>("/api/rooms", {
        method: "POST",
        body: JSON.stringify({
          roomName,
          hostName: name
        })
      });
      const nextSession = {
        roomCode: data.room.code,
        memberName: name.trim(),
        hostKey: data.hostKey
      };
      saveSession(nextSession);
      setSession(nextSession);
      setRoom(data.room);
      setJoinCode(data.room.code);
      setNotice(`Room ${data.room.code} is live. Share the code with your crew.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleJoinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSupabaseReady && !authSession) {
      setError("Sign in before joining a production room.");
      return;
    }

    setIsBusy(true);
    setError("");
    setNotice("");

    try {
      const data = await requestJson<RoomResponse>(
        `/api/rooms/${encodeURIComponent(joinCode.trim())}`,
        {
          method: "POST",
          body: JSON.stringify({
            memberName: name
          })
        }
      );
      const nextSession = {
        roomCode: data.room.code,
        memberName: name.trim()
      };
      saveSession(nextSession);
      setSession(nextSession);
      setRoom(data.room);
      setNotice(`You joined ${data.room.name}. Wait for the host to start a challenge.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSendMagicLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase) {
      return;
    }

    setIsAuthBusy(true);
    setError("");
    setNotice("");

    try {
      const redirectTo =
        process.env.NEXT_PUBLIC_AUTH_REDIRECT_URL ||
        process.env.NEXT_PUBLIC_APP_URL ||
        window.location.origin;
      const { error: signInError } = await supabase.auth.signInWithOtp({
        email: authEmail,
        options: {
          emailRedirectTo: redirectTo
        }
      });

      if (signInError) {
        throw signInError;
      }

      setNotice("Check your email for a Fan Cam sign-in link.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsAuthBusy(false);
    }
  }

  async function handleAnonymousSignIn() {
    if (!supabase) {
      return;
    }

    setIsAuthBusy(true);
    setError("");
    setNotice("");

    try {
      const { error: signInError } = await supabase.auth.signInAnonymously();

      if (signInError) {
        throw signInError;
      }

      setNotice("Signed in for this Fan Cam session.");
    } catch (requestError) {
      setError(
        `${getErrorMessage(requestError)} If anonymous auth is disabled, use the email link instead.`
      );
    } finally {
      setIsAuthBusy(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) {
      leaveRoom();
      return;
    }

    setIsAuthBusy(true);
    await supabase.auth.signOut();
    setAuthSession(null);
    setIsAuthBusy(false);
    leaveRoom();
  }

  async function handleStartChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!session?.hostKey || !room) {
      return;
    }

    setIsBusy(true);
    setError("");
    setNotice("");

    try {
      const data = await requestJson<RoomResponse>(
        `/api/rooms/${encodeURIComponent(room.code)}/challenges`,
        {
          method: "POST",
          body: JSON.stringify({
            hostKey: session.hostKey,
            prompt
          })
        }
      );
      setRoom(data.room);
      setPrompt(PROMPTS[(PROMPTS.indexOf(prompt) + 1) % PROMPTS.length] ?? PROMPTS[0]);
      setNotice("Challenge started. Everyone has 2 minutes to post.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSubmitPhoto() {
    if (!session || !room || !activeChallenge || !photo) {
      return;
    }

    setIsBusy(true);
    setError("");
    setNotice("");

    try {
      const data = await requestJson<RoomResponse>(
        `/api/rooms/${encodeURIComponent(room.code)}/submissions`,
        {
          method: "POST",
          body: JSON.stringify({
            challengeId: activeChallenge.id,
            memberName: session.memberName,
            imageDataUrl: photo,
            caption
          })
        }
      );
      setRoom(data.room);
      setPhoto(null);
      setCaption("");
      setNotice("Posted. The feed for this challenge is unlocked.");
      stopCamera();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsBusy(false);
    }
  }

  async function startCamera() {
    setCameraError("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access is not available in this browser.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 1600 }
        }
      });

      streamRef.current = stream;
      setIsCameraOn(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (requestError) {
      setCameraError(getErrorMessage(requestError));
      setIsCameraOn(false);
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setIsCameraOn(false);
  }

  function captureFrame() {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas) {
      return;
    }

    const sourceWidth = video.videoWidth || 900;
    const sourceHeight = video.videoHeight || 1200;
    const scale = Math.min(1, 1080 / sourceWidth);
    canvas.width = Math.round(sourceWidth * scale);
    canvas.height = Math.round(sourceHeight * scale);
    const context = canvas.getContext("2d");

    if (!context) {
      return;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    setPhoto(canvas.toDataURL("image/jpeg", 0.82));
  }

  function handleFileUpload(file: File | undefined) {
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => setPhoto(String(reader.result));
    reader.onerror = () => setCameraError("Could not read that photo.");
    reader.readAsDataURL(file);
  }

  function leaveRoom() {
    window.localStorage.removeItem(SESSION_KEY);
    stopCamera();
    setSession(null);
    setRoom(null);
    setPhoto(null);
    setCaption("");
    setNotice("");
    setError("");
  }

  const joinedRoom = useMemo(() => {
    if (!room || !session) {
      return null;
    }

    const currentMember = room.members.find(
      (member) => member.name.toLowerCase() === session.memberName.toLowerCase()
    );

    return {
      room,
      isHost: Boolean(session.hostKey || currentMember?.isHost),
      memberName: session.memberName
    };
  }, [room, session]);

  if (!joinedRoom) {
    return (
      <main className="app-shell">
        <section className="hero">
          <div className="hero-copy">
            <div>
              <span className="hero-kicker">Fan Cam MVP</span>
              <h1>Two minutes. One real fan moment.</h1>
              <p>
                Create a private room for your crew, start surprise photo
                challenges from the stands, the couch, Fan Fest, or the road,
                then unlock a shared timeline after everyone posts.
              </p>
            </div>
            <div className="hero-stat-grid" aria-label="Fan Cam product highlights">
              <div className="stat">
                <strong>Private</strong>
                <span>Invite-code rooms keep each crew contained.</span>
              </div>
              <div className="stat">
                <strong>2:00</strong>
                <span>Timed challenges create the BeReal-style rush.</span>
              </div>
              <div className="stat">
                <strong>Feed</strong>
                <span>Post to unlock each challenge timeline.</span>
              </div>
            </div>
          </div>

          <div className="panel-stack">
            <StatusMessages error={error} notice={notice} />
            {isSupabaseReady ? (
              <AuthPanel
                authEmail={authEmail}
                authSession={authSession}
                isAuthBusy={isAuthBusy}
                onAnonymousSignIn={() => void handleAnonymousSignIn()}
                onAuthEmailChange={setAuthEmail}
                onSendMagicLink={handleSendMagicLink}
                onSignOut={() => void handleSignOut()}
              />
            ) : null}
            <section className="panel" aria-labelledby="create-room-title">
              <p className="eyebrow">Host mode</p>
              <h2 id="create-room-title">Start a private room</h2>
              <form className="form-grid" onSubmit={handleCreateRoom}>
                <label className="field">
                  Your name
                  <input
                    className="input"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Maya"
                    required
                  />
                </label>
                <label className="field">
                  Room name
                  <input
                    className="input"
                    value={roomName}
                    onChange={(event) => setRoomName(event.target.value)}
                    placeholder="Section 118"
                    required
                  />
                </label>
                <button className="button" disabled={isBusy}>
                  Create room
                </button>
              </form>
            </section>

            <section className="panel" aria-labelledby="join-room-title">
              <p className="eyebrow">Crew mode</p>
              <h2 id="join-room-title">Join with invite code</h2>
              <form className="form-grid" onSubmit={handleJoinRoom}>
                <label className="field">
                  Your name
                  <input
                    className="input"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Jay"
                    required
                  />
                </label>
                <label className="field">
                  Invite code
                  <input
                    className="input"
                    value={joinCode}
                    onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                    placeholder="A7K9Q"
                    required
                  />
                </label>
                <button className="button secondary" disabled={isBusy}>
                  Join room
                </button>
              </form>
            </section>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <StatusMessages error={error} notice={notice} />
      <header className="room-header">
        <div>
          <p className="eyebrow">Private room</p>
          <h1>{joinedRoom.room.name}</h1>
          <div className="meta-row">
            <button
              className="code-pill"
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(joinedRoom.room.code);
                setNotice(`Copied ${joinedRoom.room.code}`);
              }}
            >
              Code <strong>{joinedRoom.room.code}</strong>
            </button>
            <span className="badge">{joinedRoom.room.members.length} friends</span>
            {joinedRoom.isHost ? <span className="badge success">Host</span> : null}
          </div>
        </div>
        <div className="room-header-actions">
          <button
            className="button secondary"
            type="button"
            onClick={() => {
              if (session) {
                void refreshRoom(session);
              }
            }}
          >
            Refresh
          </button>
          <button className="button ghost" type="button" onClick={leaveRoom}>
            Leave
          </button>
          {isSupabaseReady ? (
            <button
              className="button ghost"
              disabled={isAuthBusy}
              type="button"
              onClick={() => void handleSignOut()}
            >
              Sign out
            </button>
          ) : null}
        </div>
      </header>

      <div className="room-layout">
        <aside className="panel-stack">
          <CurrentChallenge
            activeChallenge={activeChallenge}
            hasPosted={hasPostedForActiveChallenge}
            isHost={joinedRoom.isHost}
            isBusy={isBusy}
            prompt={prompt}
            secondsLeft={secondsLeft}
            onPromptChange={setPrompt}
            onStartChallenge={handleStartChallenge}
          />

          {activeChallenge ? (
            <CapturePanel
              activeChallenge={activeChallenge}
              cameraError={cameraError}
              caption={caption}
              hasPosted={hasPostedForActiveChallenge}
              isBusy={isBusy}
              isCameraOn={isCameraOn}
              photo={photo}
              secondsLeft={secondsLeft}
              videoRef={videoRef}
              canvasRef={canvasRef}
              onCaptionChange={setCaption}
              onCapture={captureFrame}
              onFileUpload={handleFileUpload}
              onRetake={() => setPhoto(null)}
              onStartCamera={() => void startCamera()}
              onStopCamera={stopCamera}
              onSubmitPhoto={() => void handleSubmitPhoto()}
            />
          ) : null}

          <section className="panel">
            <p className="eyebrow">Room roster</p>
            <h2>Crew</h2>
            <div className="member-list">
              {joinedRoom.room.members.map((member) => (
                <span className="member-chip" key={member.name}>
                  {member.name}
                  {member.isHost ? " - host" : ""}
                </span>
              ))}
            </div>
          </section>
        </aside>

        <section className="timeline-grid" aria-labelledby="timeline-title">
          <div className="panel">
            <p className="eyebrow">Shared timeline</p>
            <h2 id="timeline-title">Challenge feed</h2>
            <p className="muted">
              Active feeds unlock after you post. Closed challenges are visible
              to the room.
            </p>
          </div>

          {joinedRoom.room.timeline.length === 0 ? (
            <div className="locked">
              No challenges yet. The host can launch the first Fan Cam moment.
            </div>
          ) : (
            joinedRoom.room.timeline.map((item) => (
              <TimelineCard
                item={item}
                key={item.challenge.id}
                memberName={joinedRoom.memberName}
              />
            ))
          )}
        </section>
      </div>
    </main>
  );
}

function AuthPanel({
  authEmail,
  authSession,
  isAuthBusy,
  onAnonymousSignIn,
  onAuthEmailChange,
  onSendMagicLink,
  onSignOut
}: {
  authEmail: string;
  authSession: SupabaseAuthSession | null;
  isAuthBusy: boolean;
  onAnonymousSignIn: () => void;
  onAuthEmailChange: (value: string) => void;
  onSendMagicLink: (event: FormEvent<HTMLFormElement>) => void;
  onSignOut: () => void;
}) {
  return (
    <section className="panel" aria-labelledby="auth-title">
      <p className="eyebrow">Production auth</p>
      <h2 id="auth-title">{authSession ? "Signed in" : "Sign in to sync rooms"}</h2>
      {authSession ? (
        <div className="form-grid">
          <p className="notice">
            {authSession.user.email
              ? `Signed in as ${authSession.user.email}.`
              : "Signed in anonymously for this device."}
          </p>
          <button className="button secondary" disabled={isAuthBusy} onClick={onSignOut}>
            Sign out
          </button>
        </div>
      ) : (
        <div className="form-grid">
          <form className="form-grid" onSubmit={onSendMagicLink}>
            <label className="field">
              Email
              <input
                className="input"
                onChange={(event) => onAuthEmailChange(event.target.value)}
                placeholder="you@example.com"
                type="email"
                value={authEmail}
              />
            </label>
            <button className="button" disabled={isAuthBusy || !authEmail}>
              Send magic link
            </button>
          </form>
          <div className="divider" />
          <button className="button secondary" disabled={isAuthBusy} onClick={onAnonymousSignIn}>
            Continue anonymously
          </button>
          <p className="muted">
            Anonymous auth is useful for event demos. Disable it later if every
            fan should verify email.
          </p>
        </div>
      )}
    </section>
  );
}

function CurrentChallenge({
  activeChallenge,
  hasPosted,
  isBusy,
  isHost,
  onPromptChange,
  onStartChallenge,
  prompt,
  secondsLeft
}: {
  activeChallenge: Challenge | null;
  hasPosted: boolean;
  isBusy: boolean;
  isHost: boolean;
  onPromptChange: (value: string) => void;
  onStartChallenge: (event: FormEvent<HTMLFormElement>) => void;
  prompt: string;
  secondsLeft: number;
}) {
  if (activeChallenge) {
    return (
      <section className="challenge-card" aria-live="polite">
        <div className="meta-row">
          <span className="badge live">Live now</span>
          {hasPosted ? <span className="badge success">Posted</span> : null}
        </div>
        <h2>{activeChallenge.prompt}</h2>
        <div className="countdown" aria-label={`${secondsLeft} seconds left`}>
          <div>
            <strong>{formatSeconds(secondsLeft)}</strong>
            <span>left</span>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="panel">
      <p className="eyebrow">Challenge control</p>
      <h2>{isHost ? "Start the next surprise" : "Waiting for the host"}</h2>
      {isHost ? (
        <form className="form-grid" onSubmit={onStartChallenge}>
          <label className="field">
            Prompt
            <textarea
              className="textarea"
              value={prompt}
              onChange={(event) => onPromptChange(event.target.value)}
            />
          </label>
          <button className="button" disabled={isBusy}>
            Start 2-minute challenge
          </button>
        </form>
      ) : (
        <p className="muted">
          Keep this room open. New challenges appear here automatically.
        </p>
      )}
    </section>
  );
}

function CapturePanel({
  activeChallenge,
  cameraError,
  caption,
  hasPosted,
  isBusy,
  isCameraOn,
  onCaptionChange,
  onCapture,
  onFileUpload,
  onRetake,
  onStartCamera,
  onStopCamera,
  onSubmitPhoto,
  photo,
  secondsLeft,
  videoRef,
  canvasRef
}: {
  activeChallenge: Challenge;
  cameraError: string;
  caption: string;
  hasPosted: boolean;
  isBusy: boolean;
  isCameraOn: boolean;
  onCaptionChange: (value: string) => void;
  onCapture: () => void;
  onFileUpload: (file: File | undefined) => void;
  onRetake: () => void;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onSubmitPhoto: () => void;
  photo: string | null;
  secondsLeft: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}) {
  if (hasPosted) {
    return (
      <section className="panel">
        <p className="eyebrow">Capture complete</p>
        <h2>You posted for this challenge.</h2>
        <p className="notice">Scroll the timeline to see everyone else&apos;s Fan Cam.</p>
      </section>
    );
  }

  return (
    <section className="panel camera-box">
      <p className="eyebrow">Capture</p>
      <h2>{activeChallenge.prompt}</h2>
      <p className="muted">{secondsLeft}s remaining. Post before the window closes.</p>

      <div className="camera-frame">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- MVP previews use local data URLs from camera captures.
          <img alt="Your Fan Cam preview" src={photo} />
        ) : (
          <>
            <video
              aria-label="Camera preview"
              autoPlay
              muted
              playsInline
              ref={videoRef}
              style={{ display: isCameraOn ? "block" : "none" }}
            />
            {!isCameraOn ? (
              <div className="camera-placeholder">
                Turn on your camera, or upload a photo if your browser blocks
                camera access.
              </div>
            ) : null}
          </>
        )}
      </div>

      <canvas className="sr-only" ref={canvasRef} />

      {cameraError ? <p className="error">{cameraError}</p> : null}

      <div className="button-row">
        {!photo && !isCameraOn ? (
          <button className="button" type="button" onClick={onStartCamera}>
            Open camera
          </button>
        ) : null}
        {!photo && isCameraOn ? (
          <>
            <button className="button" type="button" onClick={onCapture}>
              Snap Fan Cam
            </button>
            <button className="button secondary" type="button" onClick={onStopCamera}>
              Close camera
            </button>
          </>
        ) : null}
        {photo ? (
          <button className="button secondary" type="button" onClick={onRetake}>
            Retake
          </button>
        ) : null}
        <label className="button secondary">
          Upload photo
          <input
            accept="image/*"
            className="sr-only"
            onChange={(event) => onFileUpload(event.target.files?.[0])}
            type="file"
          />
        </label>
      </div>

      <label className="field">
        Caption
        <input
          className="input"
          maxLength={120}
          onChange={(event) => onCaptionChange(event.target.value)}
          placeholder="Optional: call your shot"
          value={caption}
        />
      </label>

      <button className="button" disabled={!photo || isBusy || secondsLeft <= 0} onClick={onSubmitPhoto}>
        Post to room
      </button>
    </section>
  );
}

function TimelineCard({ item, memberName }: { item: TimelineItem; memberName: string }) {
  const canView =
    item.status === "closed" ||
    item.submissions.some((submission) =>
      isSubmissionByMember(submission, item.challenge.id, memberName)
    );

  return (
    <article className="panel feed-card">
      <div className="meta-row">
        <span className={`badge ${item.status === "open" ? "live" : ""}`}>
          {item.status === "open" ? "Live" : "Closed"}
        </span>
        <span className="badge">{formatTime(item.challenge.startsAt)}</span>
      </div>
      <h3>{item.challenge.prompt}</h3>

      {!canView ? (
        <div className="locked">
          Post your Fan Cam before the timer ends to unlock this live feed.
        </div>
      ) : item.submissions.length === 0 ? (
        <p className="muted">No posts landed for this one.</p>
      ) : (
        <div className="photo-grid">
          {item.submissions.map((submission) => (
            <figure className="photo-card" key={submission.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- MVP feed photos are stored as data URLs. */}
              <img alt={`${submission.memberName}'s Fan Cam`} src={submission.imageDataUrl} />
              <figcaption className="photo-meta">
                <strong>{submission.memberName}</strong>
                {submission.caption ? <span>{submission.caption}</span> : null}
                <span>{formatTime(submission.submittedAt)}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </article>
  );
}

function StatusMessages({ error, notice }: { error: string; notice: string }) {
  if (!error && !notice) {
    return null;
  }

  return (
    <div className="panel-stack" aria-live="polite">
      {error ? <p className="error">{error}</p> : null}
      {notice ? <p className="notice">{notice}</p> : null}
    </div>
  );
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");

  for (const [key, value] of Object.entries(authHeaders)) {
    headers.set(key, value);
  }

  const response = await fetch(url, {
    ...init,
    headers
  });
  const data = (await response.json()) as unknown;

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof data.error === "string"
        ? data.error
        : "Request failed.";

    throw new Error(message);
  }

  return data as T;
}

async function getAuthHeaders() {
  const supabase = getSupabaseBrowserClient();

  if (!supabase) {
    return {};
  }

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  return token ? { Authorization: `Bearer ${token}` } : {};
}

function saveSession(session: Session) {
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}

function isSubmissionByMember(submission: Submission, challengeId: string, memberName: string) {
  return (
    submission.challengeId === challengeId &&
    submission.memberName.toLowerCase() === memberName.trim().toLowerCase()
  );
}

function formatSeconds(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}
