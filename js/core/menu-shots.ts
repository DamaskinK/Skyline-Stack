// Hand-made camera shots of the live menu, three per plot (S0005 01). Frame of the plot: origin = the plot site, x east, z south, y up.
// Every shot is an arc round the crane over the plot at 52-66 m height, so the tower site, the streets and the skyline are in frame and the horizon shows.
// Bearings were picked by eye on the contact sheets (tests/browser/s5-01-shots.mjs) among those that keep 25 m from every building and landmark
// (tests/core/menu-path.test.ts checks every frame of every shot); the landmarks of a plot are in frame in the shots that face them.
import type { Shot } from './menu-path.js';
const arc = (name: string, a0: number, sweep: number, r0: number, r1: number, h0: number, h1: number, ly = 20): Shot => ({ k: 'arc', name, c: [0, 0], a0, sweep, r: [r0, r1], h: [h0, h1], look: [0, ly, 0] });
export const MENU_SHOTS: Record<string, Shot[]> = {
  cathedral: [arc('cathedral, theatre and cathedral from the west', 2.4, 1.2, 100, 92, 52, 58), arc('the square from the east', 5.0, 1.2, 100, 92, 52, 58), arc('high pass from the north-west', 3.8, 1.2, 120, 105, 60, 66)],
  kulturpark: [arc('the park from the north', 4.8, 1.2, 100, 92, 52, 58), arc('the park from the east', 0.4, 1.2, 100, 92, 52, 58), arc('the park from the south', 2.4, 1.2, 120, 105, 60, 66)],
  'hlavna-south': [arc('the business centre from the north-east', 5.2, 1.2, 100, 92, 52, 58), arc('the business centre from the east', 0.2, 1.2, 100, 92, 52, 58), arc('high pass from the south-east', 1.9, -1.2, 120, 105, 60, 66)],   // S0006 11: the site moved among the court, BCK and Steel Arena (north-west to south-west of it), so the camera stays on the east side
  juzna: [arc('the estate from the north-east', 5.4, 1.2, 100, 92, 52, 58), arc('the estate from the south-east', 1.0, 1.2, 120, 105, 60, 66), arc('the estate, back', 0.2, -1.2, 100, 92, 52, 58)],
  terasa: [arc('the civic centre from the west', 2.6, 1.2, 120, 105, 60, 66), arc('the Magistrat from the north-east', 5.0, 1.2, 120, 105, 60, 66), arc('Trieda SNP and the Magistrat from the east', 1.2, -1.2, 100, 92, 52, 58)],   // S0006 18: the site is the lawn north of the Magistrat; Trade Center, police and Galeria stand 140-280 m east, the Magistrat 85 m south-west; all three arcs keep 25 m from the Magistrat's and the civic landmarks' boxes
};
