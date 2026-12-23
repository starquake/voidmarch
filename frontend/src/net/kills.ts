/**
 * The player's kills this season, for the gauge (#525). The server sends the
 * season's numbers every 10 s at most, so the kills heard of since the last
 * Standings are added on top. A Standings that counts a kill always comes
 * after its EnemyDestroyed, so it replaces what was added.
 */
export class SeasonKills {
  private base = 0;
  private readonly since = new Set<number>();

  /** Your kills as the gauge shows them. */
  get count(): number {
    return this.base + this.since.size;
  }

  /** Starts again from your row in a Standings; a player with nothing done yet has none. */
  standings(players: readonly { playerId: string; kills: number }[], playerId: string | undefined): void {
    this.base = players.find((p) => playerId !== undefined && p.playerId === playerId)?.kills ?? 0;
    this.since.clear();
  }

  /** Counts an enemy destroyed, when the message comes in, if you shot it down. */
  destroyed(enemyId: number, byPlayerId: string, playerId: string | undefined): void {
    if (playerId !== undefined && byPlayerId === playerId) {
      this.since.add(enemyId);
    }
  }
}
