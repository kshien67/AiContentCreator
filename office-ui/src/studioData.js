export const TILE_SIZE = 32;
export const MAP_COLS = 44;
export const MAP_ROWS = 28;

export const AGENT_ORDER = ['elena', 'marcus', 'devon', 'chloe', 'maya'];

export const PRODUCER_PROFILE = {
  id: 'producer',
  name: 'Producer (You)',
  role: 'Studio Founder',
  spawnTile: [20, 14], // Center walkway right below Checkered Coffee Lounge
  sprite: {
    skin: '#f2c6a5',
    hair: '#2a201c',
    hairStyle: 'cap',
    capColor: '#e56b4e',
    top: '#f4efe6',
    jacket: '#3b4d7a',
    pants: '#252938',
    accessory: 'none',
  },
};

export const AGENT_PROFILES = {
  elena: {
    id: 'elena',
    name: 'Elena',
    title: 'Head of Research & Strategy',
    department: 'Research',
    zone: 'Research Library Pod',
    deskTile: [7, 7],
    cafeTile: [18, 8],
    boardTile: [33, 17],
    accent: '#4a6fa5',
    camBg: 'library',
    sprite: {
      skin: '#f0c5a4',
      hair: '#5a2d22',
      hairStyle: 'bun',
      top: '#263b5e',
      jacket: '#1c2d4a',
      pants: '#282c38',
      accessory: 'glasses',
    },
    idleSpot: 'desk',
  },
  marcus: {
    id: 'marcus',
    name: 'Marcus',
    title: 'Creative Director',
    department: 'Director',
    zone: 'Screening & Direction Pod',
    deskTile: [12, 7],
    cafeTile: [21, 9],
    boardTile: [35, 17],
    accent: '#e07a5f',
    camBg: 'screening',
    sprite: {
      skin: '#c98e6b',
      hair: '#1a1718',
      hairStyle: 'short',
      top: '#232126',
      jacket: '#2f2c33',
      pants: '#3b3531',
      accessory: 'headphones',
    },
    idleSpot: 'cafe',
  },
  devon: {
    id: 'devon',
    name: 'Devon',
    title: 'Senior Video Editor',
    department: 'Editor',
    zone: 'Editing Bay Pod',
    deskTile: [30, 7],
    cafeTile: [22, 7],
    boardTile: [38, 19],
    accent: '#58a6ff',
    camBg: 'editing',
    sprite: {
      skin: '#e7ba98',
      hair: '#2b231e',
      hairStyle: 'wavy',
      top: '#444954',
      jacket: '#343842',
      pants: '#23262e',
      accessory: 'hoodie',
    },
    idleSpot: 'desk',
  },
  chloe: {
    id: 'chloe',
    name: 'Chloe',
    title: 'Art Director',
    department: 'Art',
    zone: 'Design Studio Pod',
    deskTile: [16, 19],
    cafeTile: [19, 10],
    boardTile: [33, 21],
    accent: '#f472b6',
    camBg: 'design',
    sprite: {
      skin: '#f2ccb0',
      hair: '#3d2820',
      hairStyle: 'bob',
      top: '#c86442',
      jacket: '#b25334',
      pants: '#404b59',
      accessory: 'beret',
    },
    idleSpot: 'desk',
  },
  maya: {
    id: 'maya',
    name: 'Maya',
    title: 'Social Media & Ops Manager',
    department: 'Social Ops',
    zone: 'Growth & Ops Pod',
    deskTile: [22, 19],
    cafeTile: [23, 10],
    boardTile: [36, 21],
    accent: '#4ad991',
    camBg: 'ops',
    sprite: {
      skin: '#d89f78',
      hair: '#1e1918',
      hairStyle: 'long',
      top: '#f6f3ec',
      jacket: '#dfd9cc',
      pants: '#354152',
      accessory: 'headset',
    },
    idleSpot: 'cafe',
  },
};

export const STATUS_META = {
  IDLE: { label: 'Online', dot: '#4ad991', badgeBg: 'rgba(74, 217, 145, 0.16)' },
  WORKING: { label: 'Working', dot: '#4da6ff', badgeBg: 'rgba(77, 166, 255, 0.18)' },
  DONE: { label: 'Done ✓', dot: '#4ad991', badgeBg: 'rgba(74, 217, 145, 0.22)' },
  ERROR: { label: 'Alert !', dot: '#f25757', badgeBg: 'rgba(242, 87, 87, 0.22)' },
};

export function createFallbackState() {
  const now = new Date().toISOString();
  const agents = {};
  for (const id of AGENT_ORDER) {
    const p = AGENT_PROFILES[id];
    agents[id] = {
      id,
      name: p.name,
      title: p.title,
      department: p.department,
      zone: p.zone,
      status: 'IDLE',
      task_summary:
        id === 'elena'
          ? 'Waiting for 09:00 daily scan'
          : id === 'marcus'
          ? 'Waiting for new footage in inbox/'
          : id === 'devon'
          ? 'Waiting for an approved EDL'
          : id === 'chloe'
          ? 'Waiting for a rendered reel'
          : 'Next post window ready (18:30)',
      progress_pct: null,
      current_project: null,
      output_files: [],
      last_error: null,
      updated_at: now,
      activity: [],
    };
  }
  return {
    version: 1,
    seq: 0,
    updated_at: now,
    low_power_mode: false,
    studio: {
      active_series_day: 1,
      current_project: null,
      next_daily_scan: '09:00',
    },
    agents,
    events: [],
  };
}
