/**
 * What the player changed in the world, kept by stable ids so that a street that is streamed out and back in comes back as they left it
 * (the directive's "world persistence" and "a house the player discovers should remain recognisable when revisited"). Doors for now:
 * how far open and whether locked. Ids are built from the lot's key, which is a pure function of the city seed and the street, so the
 * same house always has the same id.
 */
export interface DoorState { angle: number; locked: boolean }

export class WorldState {
  readonly doors = new Map<string, DoorState>();
  door(id: string): DoorState | undefined { return this.doors.get(id); }
  setDoor(id: string, s: DoorState): void { this.doors.set(id, s); }
  toJSON(): { doors: Array<[string, DoorState]> } { return { doors: [...this.doors] }; }
  load(j: unknown): void {
    this.doors.clear(); const d = (j as { doors?: unknown } | null)?.doors; if (!Array.isArray(d)) return;
    for (const e of d) { if (!Array.isArray(e) || typeof e[0] !== 'string') continue; const s = e[1] as Partial<DoorState>; if (typeof s?.angle === 'number' && typeof s?.locked === 'boolean' && Number.isFinite(s.angle)) this.doors.set(e[0], { angle: Math.max(0, Math.min(2, s.angle)), locked: s.locked }); }
  }
}
