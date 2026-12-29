/**
 * AIRPORTS — where the planes (`src/data/planes.ts`) stand, at their real stands. The
 * places are OpenStreetMap's (aeroway=apron stands, the general aviation apron and the
 * runway of Sofia airport, read once in 2026-12): each stand's middle and the way a plane
 * faces on it (degrees clockwise from north), and the plane kept there. A stand outside
 * the map that is played (the district alone, in tests and smoke) is left empty.
 * `systems/Airfield.ts` keeps every stand filled. `spots` are places of the airport and
 * round it that a mission may name (`{ kind: 'airport', airport, spot }` anchors), found on
 * the map of the city; on a map that does not hold them (the district) they are nowhere, and
 * a mission that needs them is not offered (`needs` in `src/data/quests.ts`).
 */
export interface AirportStand {
  /** Latitude, longitude. */
  at: [number, number];
  heading: number;
  plane: string;
}

/** A place a mission may name: where (latitude, longitude), the way a vehicle put there faces, what the player reads. */
export interface AirportSpot {
  at: [number, number];
  heading: number;
  label: string;
}

export interface AirportDef {
  id: string;
  /** The runway's two ends (latitude, longitude) and its width (m). */
  runway: { ends: [[number, number], [number, number]]; width: number };
  stands: AirportStand[];
  spots: Record<string, AirportSpot>;
}

export const AIRPORTS: AirportDef[] = [
  {
    id: 'sofia',
    // runway 09/27: 3600 m, 45 m wide
    runway: { ends: [[42.6978033, 23.3945234], [42.6950052, 23.441173]], width: 45 },
    stands: [
      // lined up and ready to go: a 747 at the west end of the runway, a Cessna at the east end
      { at: [42.697694, 23.396351], heading: 94.6, plane: 'b744' },
      { at: [42.695115, 23.439346], heading: 274.6, plane: 'c172' },
      // Terminal 2: the wide stands east of its pier (1–4), nose to the pier
      { at: [42.690224, 23.415066], heading: 253, plane: 'b744' },
      { at: [42.690822, 23.414843], heading: 253, plane: 'a320' },
      { at: [42.691392, 23.41459], heading: 253, plane: 'b744' },
      { at: [42.692023, 23.414316], heading: 253, plane: 'b738' },
      // and west of it (6–9)
      { at: [42.691414, 23.412581], heading: 72, plane: 'a320' },
      { at: [42.691024, 23.412821], heading: 72, plane: 'b738' },
      { at: [42.690657, 23.41298], heading: 72, plane: 'a320' },
      { at: [42.690295, 23.413073], heading: 72, plane: 'b738' },
      // Terminal 1 (24–28), nose to the terminal
      { at: [42.690903, 23.402585], heading: 197, plane: 'a320' },
      { at: [42.691019, 23.402062], heading: 197, plane: 'b738' },
      { at: [42.691134, 23.401542], heading: 197, plane: 'a320' },
      { at: [42.691262, 23.400939], heading: 197, plane: 'b738' },
      { at: [42.691378, 23.400415], heading: 197, plane: 'a320' },
      // the small stands north of Terminal 1 (39–44), nose to the taxiway
      { at: [42.693558, 23.399363], heading: 16, plane: 'pc12' },
      { at: [42.693627, 23.399033], heading: 16, plane: 'c172' },
      { at: [42.693698, 23.398706], heading: 16, plane: 'extra330' },
      { at: [42.693789, 23.39829], heading: 16, plane: 'c172' },
      { at: [42.69386, 23.397963], heading: 16, plane: 'pc12' },
      { at: [42.693931, 23.397633], heading: 16, plane: 'extra330' },
      // the general aviation apron
      { at: [42.688705, 23.410068], heading: 342, plane: 'c172' },
      { at: [42.688803, 23.410475], heading: 342, plane: 'extra330' },
      { at: [42.688943, 23.411055], heading: 342, plane: 'c172' },
      { at: [42.689041, 23.411462], heading: 342, plane: 'pc12' },
    ],
    spots: {
      // the general aviation apron, two stands on past its last one, 40 m from any plane
      // and 44 m from the nearest building, beside its service road
      apron: { at: [42.689265, 23.412392], heading: 342, label: 'общата авиация на летище София' },
      // the phone booth of the airport (`BOOTHS`): 30 m behind that stand and to its left, clear of where a
      // plane taxis out, its open side towards the stand
      booth: { at: [42.689012, 23.412267], heading: 20, label: 'малките самолети на летище София' },
    },
  },
];
