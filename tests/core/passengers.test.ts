// Passengers in the trams and buses (S0007 08): how many ride in each vehicle, and where they sit or stand inside it. At a stop the people of the
// stop life (js/stop-life.ts) get off and on through the doors; the count inside follows them.
import { describe, expect, it } from 'vitest';
import { DOOR_W, Passengers, PLACES, VEHICLE_BOX, capOf, setBusSeats } from '../../js/core/passengers.js';

const nodeFs = 'node:fs';
const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync(p: string, e: string): string };
const SEATS = JSON.parse(fs.readFileSync('assets/levels/kosice/buses-seats.json', 'utf8')) as Record<string, { seats: number[][]; stand: number[][] }>;
import type { Vehicle } from '../../js/core/passengers.js';

const KINDS: Vehicle[] = ['bus12', 'bus18_front', 'bus18_rear', 'tram_front', 'tram_rear'];

describe('passengers', () => {
  it('the bus passengers sit on the seats of the bus model (extras.seats of buses.glb): its cushions, its standing places by the doors', () => {
    expect(capOf('bus12')).toBe(0);       // (no seats until the model is there)
    setBusSeats(SEATS);
    for (const k of ['bus12', 'bus18_front', 'bus18_rear'] as const) {
      expect(PLACES[k].filter((p) => p.sit).map((p) => [p.x, p.y, p.z, p.rot])).toEqual(SEATS[k].seats);
      expect(PLACES[k].filter((p) => !p.sit).map((p) => [p.x, p.y, p.z])).toEqual(SEATS[k].stand);
    }
    expect(capOf('bus18')).toBe(SEATS.bus18_front.seats.length + SEATS.bus18_front.stand.length + SEATS.bus18_rear.seats.length + SEATS.bus18_rear.stand.length);
  });

  it('every place lies inside the body of its vehicle, a seat never in a doorway, and no two passengers in one spot', () => {
    for (const k of KINDS) {
      const box = VEHICLE_BOX[k], places = PLACES[k];
      expect(places.filter((p) => p.sit).length).toBeGreaterThan(6);
      expect(places.some((p) => !p.sit)).toBe(true);
      for (const p of places) {
        expect(Math.abs(p.x)).toBeLessThan(box.half - 0.15);
        expect(p.z).toBeGreaterThan(box.z0); expect(p.z).toBeLessThan(box.z1);
        if (p.sit && p.x < 0) for (const dz of box.doors) expect(Math.abs(p.z - dz)).toBeGreaterThan(DOOR_W / 2);       // (the doors are on the right, -x)
        expect(p.y).toBeGreaterThanOrEqual(box.floor);
      }
      for (let i = 0; i < places.length; i++) for (let j = i + 1; j < places.length; j++) expect(Math.hypot(places[i].x - places[j].x, places[i].z - places[j].z)).toBeGreaterThan(0.35);
    }
  });

  it('the tram passengers sit on the seats of the model: 0.84 m up, in pairs against the walls, half the rows facing back', () => {
    const seats = [...PLACES.tram_front, ...PLACES.tram_rear].filter((p) => p.sit);
    expect(new Set(seats.map((p) => p.y))).toEqual(new Set([0.84]));
    expect(new Set(seats.map((p) => Math.abs(p.x)))).toEqual(new Set([0.55, 0.93]));
    expect(seats.filter((p) => p.rot !== 0).length).toBeGreaterThan(seats.length / 3);
  });

  it('a vehicle starts with some passengers, the same every time; at a stop the ones getting off leave and the ones getting on come in, never more than there is room for', () => {
    const a = new Passengers(), b = new Passengers();
    expect(a.count('t2', 30)).toBe(b.count('t2', 30));
    const counts = Array.from({ length: 20 }, (_, i) => a.count(`b${i}`, 20));
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(1); expect(Math.max(...counts)).toBeLessThanOrEqual(20);
    expect(new Set(counts).size).toBeGreaterThan(3);
    const n = a.count('b1', 20);
    a.visit('b1', 2, 3, 20); expect(a.count('b1', 20)).toBe(Math.min(20, Math.max(0, n - 2) + 3));
    a.visit('b1', 99, 0, 20); expect(a.count('b1', 20)).toBe(0);
    a.visit('b1', 0, 50, 20); expect(a.count('b1', 20)).toBe(20);
  });
});
