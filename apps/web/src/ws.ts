import type { ClientEvent, ServerEvent } from "@mus/shared";
import { WS_PATH } from "@mus/shared";

export function connectGameSocket(onEvent: (event: ServerEvent) => void): {
  send: (event: ClientEvent) => void;
  close: () => void;
} {
  const protocol = window.location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${protocol}://${window.location.host}${WS_PATH}`);

  socket.addEventListener("message", (message) => {
    const event = JSON.parse(String(message.data)) as ServerEvent;
    onEvent(event);
  });

  return {
    send(event) {
      socket.send(JSON.stringify(event));
    },
    close() {
      socket.close();
    },
  };
}
