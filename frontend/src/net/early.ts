import type { SocketLike } from './connection.ts';

/** The game's WebSocket address on the page's own server. */
export function gameSocketUrl(location: Pick<Location, 'protocol' | 'host'>): string {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

/**
 * The game's socket, opened once every byte is in and the player has a name
 * (#560): its handshake then overlaps the game's last work, such as decoding
 * the music. It says nothing: the connection that takes it says hello once
 * the game is ready.
 */
export class EarlySocket {
  private socket: SocketLike | undefined;
  private taken = false;

  /** token resolves once the downloads are done and the name is known; undefined to play alone, which opens nothing. */
  constructor(token: Promise<string | undefined>, open: () => SocketLike) {
    void token.then((t) => {
      if (t !== undefined && !this.taken) {
        this.socket = open();
      }
    });
  }

  /** The socket, once, if it was opened by now; later it opens none. */
  take(): SocketLike | undefined {
    this.taken = true;
    const socket = this.socket;
    this.socket = undefined;

    return socket;
  }
}
