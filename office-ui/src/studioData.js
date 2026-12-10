export const AGENT_ORDER = ['elena', 'marcus', 'devon', 'chloe', 'maya'];

export const AGENT_PROFILES = {
  elena: {
    id: 'elena',
    name: 'Elena',
    initial: 'E',
    title: 'Head of Research & Strategy',
    department: 'Research',
    zone: 'Research Library',
    deskPos: [-5.1, 0, -3.2],
    chairPos: [-5.1, 0, -2.3],
    chairRotY: Math.PI,
    loungePos: [3.6, 0, 1.5],
    loungeRotY: 0.7,
    accent: '#2d4263',
    outfit: {
      top: '#263b5e',
      inner: '#f6f2ea',
      pants: '#2c303a',
      skin: '#f0c5a4',
      hair: '#4a2b20',
      hairStyle: 'bun',
      accessory: 'glasses',
    },
    idleBehavior: 'desk_coffee',
  },
  marcus: {
    id: 'marcus',
    name: 'Marcus',
    initial: 'M',
    title: 'Creative Director',
    department: 'Director',
    zone: 'Screening Room',
    deskPos: [-0.5, 0, -3.2],
    chairPos: [-0.5, 0, -2.3],
    chairRotY: Math.PI,
    loungePos: [4.2, 0, 3.8],
    loungeRotY: -2.4,
    accent: '#3b3532',
    outfit: {
      top: '#232124',
      inner: '#232124',
      pants: '#3a3531',
      skin: '#c98e6b',
      hair: '#1c1817',
      hairStyle: 'fade',
      accessory: 'headphones',
    },
    idleBehavior: 'lounge_walk',
  },
  devon: {
    id: 'devon',
    name: 'Devon',
    initial: 'D',
    title: 'Senior Video Editor',
    department: 'Editor',
    zone: 'Editing Bay',
    deskPos: [4.5, 0, -3.1],
    chairPos: [4.5, 0, -2.15],
    chairRotY: Math.PI,
    loungePos: [5.5, 0, 0.9],
    loungeRotY: 2.8,
    accent: '#4d5563',
    outfit: {
      top: '#444952',
      inner: '#333740',
      pants: '#282b30',
      skin: '#e7ba98',
      hair: '#2a221d',
      hairStyle: 'wavy',
      accessory: 'hoodie',
    },
    idleBehavior: 'desk_look',
  },
  chloe: {
    id: 'chloe',
    name: 'Chloe',
    initial: 'C',
    title: 'Art Director',
    department: 'Art',
    zone: 'Design Studio',
    deskPos: [-4.4, 0, 2.35],
    chairPos: [-4.4, 0, 3.25],
    chairRotY: Math.PI,
    loungePos: [3.4, 0, 3.4],
    loungeRotY: 1.2,
    accent: '#c86442',
    outfit: {
      top: '#c86442',
      inner: '#fbf6ee',
      pants: '#45515e',
      skin: '#f2ccb0',
      hair: '#3b2820',
      hairStyle: 'bob',
      accessory: 'stylus',
    },
    idleBehavior: 'desk_coffee',
  },
  maya: {
    id: 'maya',
    name: 'Maya',
    initial: 'M',
    title: 'Social Media & Ops Manager',
    department: 'Social Ops',
    zone: 'Growth & Ops Desk',
    deskPos: [0.3, 0, 2.35],
    chairPos: [0.3, 0, 3.25],
    chairRotY: Math.PI,
    loungePos: [4.8, 0, 1.2],
    loungeRotY: 2.3,
    accent: '#4f7d63',
    outfit: {
      top: '#f7f4ee',
      inner: '#e9e2d5',
      pants: '#3a4654',
      skin: '#d89f78',
      hair: '#201a18',
      hairStyle: 'long',
      accessory: 'headset',
    },
    idleBehavior: 'lounge_walk',
  },
};

export const STATUS_META = {
  IDLE: {
    label: 'Idle',
    color: '#5c8a6d',
    bg: 'rgba(92, 138, 109, 0.14)',
  },
  WORKING: {
    label: 'Working',
    color: '#3c6ea8',
    bg: 'rgba(60, 110, 168, 0.15)',
  },
  DONE: {
    label: 'Done',
    color: '#2e8b57',
    bg: 'rgba(46, 139, 87, 0.15)',
  },
  ERROR: {
    label: 'Error',
    color: '#c6453d',
    bg: 'rgba(198, 69, 61, 0.15)',
  },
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
