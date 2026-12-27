// ui/modelTabIcons.jsx — Icons for the model sections, shared by the desktop tab bar and the phone switcher
// ── Inline SVG icons ─────────────────────────────────────────────────────────

const ic = (w, h, children) => (
  <svg width={w} height={h} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

// Primary bar — 13×13
export const IconDraw     = () => ic(13, 13, <><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></>);
export const IconDescribe = () => ic(13, 13, <><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/><path d="M5 3v4"/><path d="M3 5h4"/><path d="M19 17v4"/><path d="M17 19h4"/></>);
export const IconDefine   = () => ic(13, 13, <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>);
export const IconHealth   = () => ic(13, 13, <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>);

// Sub-bar — 11×11
const IconEntities  = () => ic(11, 11, <><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></>);
const IconQueues    = () => ic(11, 11, <><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></>);
const IconBEvents   = () => ic(11, 11, <><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></>);
const IconCEvents   = () => ic(11, 11, <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>);
const IconSections  = () => ic(11, 11, <><rect x="3" y="4" width="18" height="5" rx="1"/><rect x="3" y="15" width="18" height="5" rx="1"/><line x1="7" y1="9" x2="7" y2="15"/><line x1="17" y1="9" x2="17" y2="15"/></>);
const IconSchedules = () => ic(11, 11, <><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></>);
const IconModelData = () => ic(11, 11, <><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></>);
const IconGoals     = () => ic(11, 11, <><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></>);
const IconContainer = () => ic(11, 11, <><path d="M5 4h14l-1 16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 4Z"/><line x1="4" y1="4" x2="20" y2="4"/><line x1="9" y1="11" x2="15" y2="11"/></>);
const IconEvidence  = () => ic(11, 11, <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><polyline points="9 15 11 17 15 13"/></>);

export const SUB_ICONS = {
  entities: <IconEntities />,
  queues:   <IconQueues />,
  bevents:  <IconBEvents />,
  cevents:  <IconCEvents />,
  sections: <IconSections />,
  schedules:<IconSchedules />,
  goals:    <IconGoals />,
  state:    <IconModelData />,
  containers: <IconContainer />,
  evidence: <IconEvidence />,
};

export const DEFINE_TAB_IDS = ["entities", "queues", "containers", "bevents", "cevents", "sections", "schedules", "goals", "evidence", "state"];
