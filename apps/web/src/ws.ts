import type { ClientEvent, ServerEvent } from "@mus/shared";
import { WS_PATH } from "@mus/shared";

export type GameSocket = {
  send: (event: ClientEvent) => void;
  close: () => void;
};

export function connectGameSocket(handlers: {
  onEvent: (event: ServerEvent) => void;
  onOpen?: () => void;
  onClose?: () => void;
}): GameSocket {
  let socket: WebSocket | null = null;
  let closed = false;
  let retry = 0;
  let timer: number | undefined;

  const connect = () => {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    socket = new WebSocket(`${protocol}://${window.location.host}${WS_PATH}`);

    socket.addEventListener("open", () => {
      retry = 0;
      handlers.onOpen?.();
    });

    socket.addEventListener("message", (message) => {
      const event = JSON.parse(String(message.data)) as ServerEvent;
      handlers.onEvent(event);
    });

    socket.addEventListener("close", () => {
      if (closed) return;
      handlers.onClose?.();
      const delay = Math.min(8000, 400 * 2 ** retry);
      retry += 1;
      timer = window.setTimeout(connect, delay);
    });
  };

  connect();

  return {
    send(event) {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(event));
      }
    },
    close() {
      closed = true;
      if (timer !== undefined) window.clearTimeout(timer);
      socket?.close();
    },
  };
}
