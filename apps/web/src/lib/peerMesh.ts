export type PeerLinkState = "connecting" | "connected" | "failed";

/**
 * `from` and `to` are link ids. Every RTCPeerConnection gets a new, higher id, so a
 * receiver can tell a reloaded peer from the one it was talking to. Only `hello` may
 * have `to: null`: it announces a link before the other side's id is known.
 */
type Signal = { from: number; to: number | null } & (
  | { kind: "hello" }
  | { kind: "offer" | "answer"; sdp: RTCSessionDescriptionInit }
  | { kind: "ice"; candidate: RTCIceCandidateInit }
);

type SignalBody =
  | { kind: "hello" }
  | { kind: "offer" | "answer"; sdp: RTCSessionDescriptionInit }
  | { kind: "ice"; candidate: RTCIceCandidateInit };

type Link = {
  id: number;
  pc: RTCPeerConnection;
  remoteId: number | null;
  /** An SDP from `remoteId` was accepted, so this connection cannot serve another remote. */
  bound: boolean;
  iceQueue: RTCIceCandidateInit[];
  work: Promise<void>;
  /** When the link stopped being connected. Null while connected. */
  downSince: number | null;
  lastResend: number;
};

export type MeshPeer = { playerId: string; connected: boolean };

export type PeerMeshController = {
  setPeers: (peers: MeshPeer[]) => void;
  setLocalStream: (stream: MediaStream | null) => void;
  receive: (fromPlayerId: string, payload: unknown) => void;
  close: () => void;
};

const CONNECT_TIMEOUT_MS = 12_000;
const MAX_CONNECT_TIMEOUT_MS = 30_000;
const DISCONNECT_TIMEOUT_MS = 5_000;
const RESEND_MS = 3_000;
/** Per peer. Each player uploads three copies, so a phone needs three times this. */
const MAX_VIDEO_BITRATE = 250_000;
const MAX_VIDEO_FPS = 20;

export function createPeerMesh(options: {
  myPlayerId: string;
  iceServers: RTCIceServer[];
  send: (toPlayerId: string, payload: unknown) => void;
  onStream: (peerId: string, stream: MediaStream | null) => void;
  onState: (peerId: string, state: PeerLinkState | null) => void;
}): PeerMeshController {
  const { myPlayerId, iceServers, send, onStream, onState } = options;
  const links = new Map<string, Link>();
  const failures = new Map<string, number>();
  let peers = new Map<string, MeshPeer>();
  let localStream: MediaStream | null = null;
  let lastId = 0;

  // One fixed side makes every offer, so two offers can never collide.
  const isOfferer = (peerId: string) => myPlayerId > peerId;
  const isCurrent = (peerId: string, link: Link) => links.get(peerId) === link;

  const signal = (peerId: string, link: Link, body: SignalBody) => {
    send(peerId, { ...body, from: link.id, to: link.remoteId } satisfies Signal);
  };

  // localDescription includes the candidates found so far, so a resend also recovers lost ones.
  const sendDescription = (peerId: string, link: Link, kind: "offer" | "answer") => {
    const sdp = link.pc.localDescription;
    if (sdp) signal(peerId, link, { kind, sdp: sdp.toJSON() });
  };

  // Tracks are swapped in place, so a camera that starts late needs no new negotiation.
  const syncTracks = async (pc: RTCPeerConnection) => {
    await Promise.all(
      pc.getTransceivers().map(async ({ sender, receiver }) => {
        const track = localStream?.getTracks().find((item) => item.kind === receiver.track.kind) ?? null;
        if (sender.track !== track) await sender.replaceTrack(track);
      }),
    );
  };

  const enqueue = (peerId: string, link: Link, task: () => Promise<void>) => {
    link.work = link.work
      .then(() => (isCurrent(peerId, link) ? task() : undefined))
      .catch((error: unknown) => {
        // The watchdog replaces a link that does not connect.
        if (isCurrent(peerId, link)) console.warn("[mesh]", peerId, error);
      });
  };

  const open = (peerId: string, remoteId: number | null): Link => {
    const pc = new RTCPeerConnection({ iceServers });
    lastId = Math.max(Date.now(), lastId + 1);
    const link: Link = {
      id: lastId,
      pc,
      remoteId,
      bound: false,
      iceQueue: [],
      work: Promise.resolve(),
      downSince: Date.now(),
      lastResend: Date.now(),
    };
    links.set(peerId, link);
    onState(peerId, "connecting");

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) signal(peerId, link, { kind: "ice", candidate: candidate.toJSON() });
    };
    pc.ontrack = () => {
      // Built from the receivers because event.streams can be empty or split per track.
      onStream(peerId, new MediaStream(pc.getReceivers().map((receiver) => receiver.track)));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        link.downSince = null;
        failures.delete(peerId);
        onState(peerId, "connected");
        void limitVideo(pc);
        return;
      }
      link.downSince ??= Date.now();
      onState(peerId, pc.connectionState === "failed" ? "failed" : "connecting");
    };

    if (isOfferer(peerId)) {
      // A shared stream label keeps audio and video in sync on the other side.
      const streams = [new MediaStream()];
      pc.addTransceiver("audio", { direction: "sendrecv", streams });
      pc.addTransceiver("video", { direction: "sendrecv", streams });
    }
    signal(peerId, link, { kind: "hello" });
    if (remoteId !== null) offer(peerId, link);
    return link;
  };

  const drop = (peerId: string) => {
    links.get(peerId)?.pc.close();
    links.delete(peerId);
    onStream(peerId, null);
  };

  const reopen = (peerId: string, remoteId: number | null) => {
    drop(peerId);
    return open(peerId, remoteId);
  };

  const offer = (peerId: string, link: Link) => {
    if (!isOfferer(peerId)) return;
    enqueue(peerId, link, async () => {
      if (link.bound) return;
      if (!link.pc.localDescription) {
        await syncTracks(link.pc);
        await link.pc.setLocalDescription(await link.pc.createOffer());
      }
      sendDescription(peerId, link, "offer");
    });
  };

  const applyRemote = async (link: Link, sdp: RTCSessionDescriptionInit) => {
    await link.pc.setRemoteDescription(sdp);
    for (const candidate of link.iceQueue.splice(0)) await link.pc.addIceCandidate(candidate);
  };

  const handle = (peerId: string, link: Link, message: Signal) => {
    if (message.kind === "hello") {
      if (message.to !== link.id) signal(peerId, link, { kind: "hello" });
      offer(peerId, link);
      return;
    }
    if (message.kind === "ice") {
      enqueue(peerId, link, async () => {
        if (link.pc.remoteDescription) await link.pc.addIceCandidate(message.candidate);
        else link.iceQueue.push(message.candidate);
      });
      return;
    }
    if (link.bound) {
      // A repeated offer means the answer was lost.
      if (message.kind === "offer") {
        enqueue(peerId, link, async () => sendDescription(peerId, link, "answer"));
      }
      return;
    }
    link.bound = true;
    enqueue(peerId, link, async () => {
      await applyRemote(link, message.sdp);
      if (message.kind === "answer") return;
      const label = new MediaStream();
      for (const transceiver of link.pc.getTransceivers()) {
        transceiver.direction = "sendrecv";
        transceiver.sender.setStreams?.(label);
      }
      await syncTracks(link.pc);
      await link.pc.setLocalDescription(await link.pc.createAnswer());
      sendDescription(peerId, link, "answer");
    });
  };

  const receive = (peerId: string, payload: unknown) => {
    let link = links.get(peerId);
    // Without a link the message is not needed: opening one sends a hello, which is answered.
    if (!link || !isSignal(payload)) return;
    if (payload.to !== null && payload.to !== link.id) return;
    if (link.remoteId !== null && payload.from < link.remoteId) return;
    if (payload.from !== link.remoteId) {
      if (link.bound) {
        // The peer replaced its connection. This one can never reach the new one.
        reopen(peerId, payload.from);
        return;
      }
      link.remoteId = payload.from;
    }
    handle(peerId, link, payload);
  };

  const watchdog = setInterval(() => {
    const now = Date.now();
    for (const [peerId, link] of links) {
      if (link.downSince === null || !peers.get(peerId)?.connected) continue;
      const failed = failures.get(peerId) ?? 0;
      const state = link.pc.connectionState;
      const patience =
        state === "failed"
          ? 0
          : state === "disconnected"
            ? DISCONNECT_TIMEOUT_MS
            : Math.min(CONNECT_TIMEOUT_MS * (failed + 1), MAX_CONNECT_TIMEOUT_MS);
      if (now - link.downSince < patience) {
        if (!link.bound && now - link.lastResend >= RESEND_MS) {
          link.lastResend = now;
          if (link.remoteId === null) signal(peerId, link, { kind: "hello" });
          else offer(peerId, link);
        }
        continue;
      }
      failures.set(peerId, failed + 1);
      reopen(peerId, null);
    }
  }, 1_000);

  return {
    setPeers(next) {
      peers = new Map(next.filter((peer) => peer.playerId !== myPlayerId).map((peer) => [peer.playerId, peer]));
      for (const peerId of peers.keys()) {
        if (!links.has(peerId)) open(peerId, null);
      }
      for (const peerId of [...links.keys()]) {
        if (peers.has(peerId)) continue;
        drop(peerId);
        failures.delete(peerId);
        onState(peerId, null);
      }
    },
    setLocalStream(stream) {
      localStream = stream;
      for (const [peerId, link] of links) enqueue(peerId, link, () => syncTracks(link.pc));
    },
    receive,
    close() {
      clearInterval(watchdog);
      for (const peerId of [...links.keys()]) {
        drop(peerId);
        onState(peerId, null);
      }
    },
  };
}

async function limitVideo(pc: RTCPeerConnection): Promise<void> {
  for (const { sender, receiver } of pc.getTransceivers()) {
    if (receiver.track.kind !== "video") continue;
    const parameters = sender.getParameters();
    for (const encoding of parameters.encodings) {
      encoding.maxBitrate = MAX_VIDEO_BITRATE;
      encoding.maxFramerate = MAX_VIDEO_FPS;
    }
    // A browser that rejects the limit still sends video, only heavier.
    await sender.setParameters(parameters).catch((error: unknown) => console.warn("[mesh]", error));
  }
}

function isSignal(value: unknown): value is Signal {
  if (!value || typeof value !== "object") return false;
  const { kind, from, to } = value as Record<string, unknown>;
  if (typeof from !== "number") return false;
  if (kind === "hello") return to === null || typeof to === "number";
  return typeof to === "number" && (kind === "offer" || kind === "answer" || kind === "ice");
}
