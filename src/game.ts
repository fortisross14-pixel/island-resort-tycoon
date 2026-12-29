import { Vector3 } from 'three';
import { KEYS, store } from './store';
import { BUILD, update, updateText } from './update';
import { MODULES } from './sim/modules';
import { spotOf, starText } from './sim/spots';
import { SKY_NAMES, SKY_TIPS, type Sky } from './sim/weather';
import type { IslandEvent } from './sim/islandEvents';
import { WeatherView } from './render/weatherView';
import { EventCard } from './ui/eventCard';
import { BUILDINGS, BUILDING_KINDS, PATH_COST, zoneOf, type BuildingKind } from './sim/buildings';
import { toLocal, toMap, wrapAngle, type Pt, type Rect } from './sim/geometry';
import { suggest, type Placement } from './sim/placing';
import { tidyStroke, travelled } from './sim/strokes';
import { History } from './sim/history';
import { World, manhattanSteps, type Building, type PathPlan, type Tile } from './sim/world';
import { GUEST_TYPES, type NightReport, Sim, TICK, type Guest, type SimEvent } from './sim/sim';
import { THANKS, boatDef } from './sim/boats';
import { SeasonView, seasonChip, seasonLine, seasonPanel } from './ui/seasonView';
import { guideHtml } from './ui/fitView';
import { broughtHtml } from './ui/upgradeView';
import { isUpgrade, tidyPicks, upgradeNode } from './sim/upgrades';
import { boatCards, wayHtml, wishText } from './ui/boatView';
import { askLine, inviteHtml, nameOfGuest } from './ui/regularView';
import { TRAITS } from './sim/regulars';
import { parseSave, type SaveFile } from './sim/save';
import { CoinPops } from './render/coinPops';
import { RoomBadges } from './render/roomBadges';
import { conditionOf } from './sim/world';
import { FerryView, GuestView } from './render/guestView';
import { InfoPanel } from './ui/panel';
import { NightReportView } from './ui/report';
import { GoalsView, certificateHtml, milestoneHtml, type NewGameChoice } from './ui/goals';
import { HomeScreen } from './ui/home';
import { Profile, type ProfileData } from './sim/profile';
import { MEDAL_NAMES, SCENARIOS, TWISTS, applyPrebuilt, type MedalTier } from './sim/scenario';
import { islandLayout } from './sim/islands';

/** The sandbox is played on the biggest island so far. */
const SANDBOX_ISLAND = 'twinPalms';
import { Stage } from './render/stage';
import { WorldView } from './render/worldView';
import { ActivityView } from './render/activityView';
import { MAX_ROUTE, SLOTS, SLOT_NAMES, activityOf, activityPrice, canStepOn, landmarksOn, routeQuality, routeScale, routeStarts, type Slot } from './sim/activities';
import { GREET, ROLE_NAMES, hubTask, type Role } from './sim/staff';
import { setWindowGlow } from './render/models';
import { Hud, designId, type PeopleData, type Speed, type Tab, type TrayItem } from './ui/hud';
import { Sound } from './ui/sfx';
import { monthName, monthYear } from './sim/calendar';
import { Coach, type CoachState } from './ui/coach';
import type { HighlightTone, RoomMark } from './render/worldView';
import { InteriorEditor } from './ui/interior';
import { RoomDesigner, type DesignerView } from './ui/designer';
import { ownStrokes } from './ui/lookButtons';
import { CheckInChallenge } from './ui/checkIn';
import { MapFlags, type MapFlag } from './render/mapFlags';
import { LODGES, designClass, designComfort, designCost, lodgeOf } from './sim/designs';
import { VERDICTS, fitHtml } from './ui/fitView';
import { verdictOf, type Match } from './sim/match';
import { HOTEL_KINDS, MAIN_MIN, SHELL_TILE } from './sim/mainBuilding';
import { PRICE_STEPS, priceOf, roomRateOf, type PriceStep } from './sim/needs';

type Tool =
  | { type: 'none' }
  | { type: 'path' }
  | { type: 'land' }
  /** `turn`: how far you've turned it from the way it would face by itself. */
  | { type: 'build'; kind: BuildingKind; turn: number; /** The room design going up (Pass 13). */ design?: number }
  | { type: 'demolish' }
  /** Carrying a building to a new spot (Pass 5). */
  | { type: 'move'; id: number; turn: number }
  /** Painting the beach area: the first tile decides whether the drag tags or untags. */
  | { type: 'beach'; on: boolean | null }
  /** Drawing a hike trail or boat route for an activity hub (Pass 4 step 3). */
  | { type: 'route'; hubId: number; tiles: Tile[] };


type Settings = { sound: boolean; reduceMotion: boolean };

function loadSettings(): Settings {
  const osReduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    const s = JSON.parse(store.get(KEYS.settings) ?? '{}') as Partial<Settings>;
    return { sound: s.sound ?? true, reduceMotion: s.reduceMotion ?? osReduce };
  } catch {
    return { sound: true, reduceMotion: osReduce };
  }
}
/** Real seconds between autosaves while the clock runs. */
const AUTOSAVE_SECONDS = 5;

/** Pointer travel (px) below which a press counts as a tap. */
const TAP_SLOP = 8;
/** Fingers wobble more than a mouse. */
const TOUCH_SLOP = 14;
/** Something picked to bulldoze: a building, a bit of path, or a tile of jungle or rock. */
type Mark = Tile & { building?: number; path?: boolean };

/** Keys that pan the view, as a screen direction. */
const PAN_KEYS: Record<string, [number, number]> = {
  w: [0, -1],
  arrowup: [0, -1],
  s: [0, 1],
  arrowdown: [0, 1],
  a: [-1, 0],
  arrowleft: [-1, 0],
  d: [1, 0],
  arrowright: [1, 0],
};

interface Ptr {
  /** Mouse button that started it (2 = right). */
  btn?: number;
  x: number;
  y: number;
  sx: number;
  sy: number;
}

/** The same, for fingers. */
const TOUCH_HINTS: Partial<Record<Tool['type'], string>> = {
  path: 'Draw a path, or tap where it should lead',
  build: 'Tap the map to choose a spot, or drag the building',
  move: 'Tap the new spot, or drag the building',
  demolish: 'Tap a building (50% back) · drag over paths and jungle',
};
const GUEST_HINT = 'Drag a guest onto a room';

const HINTS: Record<Tool['type'], string> = {
  route: 'Drag from the hub past the landmarks · ✓ to save',
  land: 'Tap a plot next to your island',
  none: '',
  path: 'Draw any curve, or tap to extend the nearest path',
  build: 'Tap where it should go · R or ⟳ turns it',
  demolish: 'Tap a building (50% back) · drag over paths and jungle',
  move: 'Tap where it should go · R or ⟳ turns it',
  beach: 'Drag over your sand to mark the beach · drag over it again to clear · it needs a path',
};

/**
 * Glue between input, the World and the views. Touch rules:
 * one finger = the active tool (or pan when no tool), two fingers = pan + pinch.
 * Mouse: left = tool/pan, right drag = turn and tilt, middle drag = pan, wheel = zoom.
 */
const SKY_ICONS: Record<Sky, string> = { sun: '☀️', cloud: '⛅', rain: '🌧️', storm: '⛈️', heat: '🔥' };

export class Game {
  readonly world: World;
  readonly history: History;
  readonly sim: Sim;
  private stage: Stage;
  private view: WorldView;
  private guestView: GuestView;
  private ferryView: FerryView;
  private coinPops: CoinPops;
  private badges: RoomBadges;
  private badgesAt = 0;
  /** Room income this frame per building, popped as one coin each (Pass 6). */
  private roomPops = new Map<number, number>();
  private panel: InfoPanel;
  private report: NightReportView;
  private season: SeasonView;
  private goals: GoalsView;
  private newGame: HomeScreen;
  /** What carries over between missions: experience, research and medals (Pass 4 step 4). */
  readonly profile: Profile;
  private certificate: HTMLElement;
  /** Pass 8: the Main Building's floor plan, and the walls being drawn. */
  private interior!: InteriorEditor;
  /** Pass 13: the room designer, and whether it was opened from the Main Building. */
  private designer!: RoomDesigner;
  private backToMain = false;
  /** Pass 17: the check-in challenge. */
  private challenge!: CheckInChallenge;
  private flags!: MapFlags;
  private mainDraw: { from: Pt; rect: Rect } | null = null;
  /** Medals won at the moment on screen, and the speed to go back to (Pass 5). */
  private milestone: { won: Array<{ tier: MedalTier; xp: number; first: boolean }>; speed: Speed } | null = null;
  private speed: Speed = 1;
  private tickAcc = 0;
  private sinceSave = 0;
  /** Perfect check-ins in a row, for the sound. */
  private matchRun = 0;
  private gaveUpToast = 0;
  private tab: Tab = 'none';
  private sfx = new Sound();
  private settings = loadSettings();
  private researchKey = '';
  private savedXp = -1;
  private lightInit = false;
  private peopleRole: Role = 'operations';
  private offerShown: Role | null = null;
  private activityView: ActivityView;
  private weatherView: WeatherView;
  private eventCard: EventCard;
  private planRefresh = 0;
  private coach!: Coach;
  private coachCounts = { arrivals: 0, checkIns: 0, nights: 0, hearts: 0, boats: 0 };
  /** The speed to go back to after a lesson. */
  private coachSpeed: Speed = 1;
  /** The arrival card being placed (dragged, or tapped then a room tapped). */
  private selectedGuest: number | null = null;
  /** Which free room is on offer to them, best first. */
  private offerAt = 0;
  private cardDrag: { id: number; sx: number; sy: number; moved: boolean } | null = null;
  private hud: Hud;
  private tool: Tool = { type: 'none' };
  private ptrs = new Map<number, Ptr>();
  /** Pan keys held down (WASD and arrows). */
  private panKeys = new Set<string>();
  /** What the current single-pointer press is doing. */
  private press: 'none' | 'tool' | 'pan' | 'orbit' | 'gesture' = 'none';
  /** The footpath being drawn: raw pointer points on the ground. */
  private stroke: Pt[] | null = null;
  /** Bulldozing by dragging: what was last cleared. */
  private sweep: { last: string; done: number } | null = null;
  private ghostAt: Pt | null = null;
  /** The last press came from a finger or pen: things wait for the Build button, and one finger moves the map. */
  private touch = false;
  /** Holding the building you're placing: where the finger is from its middle. */
  private grab: Pt | null = null;
  /** Finger on the walls you drew before, or starting new ones. */
  private wallGrab: Pt | null = null;
  private oldWalls: { from: Pt; rect: Rect } | null = null;
  /** Waiting for a yes: a path, a plot of land, things to bulldoze. */
  private pathPlan: { line: Pt[]; plan: PathPlan } | null = null;
  private plotPick: Tile | null = null;
  private marks = new Map<string, Mark>();
  /** The map keeps gliding a little after a swipe. */
  private fling: { x: number; y: number } | null = null;
  private swipe = { x: 0, y: 0, at: 0 };
  private twist = 0;
  private ghost: Placement | null = null;
  /** Snap to paths and neighbours (Alt turns it off for a moment). */
  private snap = true;
  private trayDrag: { item: TrayItem; sx: number; sy: number; moved: boolean; again: boolean; /** Finger still down on the card since then. */ wait?: number } | null = null;
  private saveTimer = 0;
  private idle = 0;
  private lastInput = 0;

  constructor(canvas: HTMLCanvasElement, hudRoot: HTMLElement) {
    const { save, discarded, note } = loadSave();
    this.world = save ? World.fromSnapshot(save.world) : World.onIsland(islandLayout(SCENARIOS[0].island));
    this.sim = new Sim(this.world);
    this.sim.living = true;
    this.sim.hosting = true;
    this.profile = loadProfile(save?.sim?.research.done ?? []);
    this.sim.research = this.profile.research;
    this.sim.sharedResearch = true;
    this.sim.regulars = this.profile.regulars;
    let simLoaded = false;
    if (save?.sim) {
      try {
        this.sim.restore(save.sim);
        simLoaded = true;
      } catch {
        this.sim.reset();
      }
    }
    // Resorts from before Pass 5 get their Welcome Center too.
    if (this.world.layout.terrain) this.world.placeWelcomeCenter();
    if (save) this.world.ensureDesigns(this.sim.roomRates);
    else {
      this.world.carryDesigns(this.profile.designs);
      this.world.ensureDesigns();
    }
    this.history = new History(this.world);
    this.stage = new Stage(canvas);
    this.view = new WorldView(this.stage, this.world);
    this.guestView = new GuestView(this.stage, this.sim);
    this.ferryView = new FerryView(this.stage, this.sim);
    this.activityView = new ActivityView(this.stage, this.world, this.sim);
    this.coinPops = new CoinPops(this.stage);
    this.weatherView = new WeatherView(this.stage, this.view.lite);
    this.weatherView.onThunder = () => this.sfx.play('thunder');
    this.badges = new RoomBadges(this.stage);
    this.flags = new MapFlags(this.stage);
    this.hud = new Hud(hudRoot, {
      onMaintenance: (level) => {
        this.sim.maintenance = level;
        this.refreshRatings();
        this.save();
      },
      onTrayDown: (item, e) => this.onTrayDown(item, e),
      onTraySelect: (item) => this.selectTrayItem(item),
      onMenu: () => this.putDown(),
      onGuide: () => this.coach.openList(),
      onEditDesign: (id) => this.openDesigner(id),
      onGoals: () => {
        this.putDown();
        const open = !this.goals.isOpen;
        if (open) this.setTab('none');
        this.goals.toggle(open);
      },
      onToggleSound: () => this.applySettings({ ...this.settings, sound: !this.settings.sound }),
      onUpdate: async () =>
        updateText(
          await update(BUILD, {
            fetch: (url, init) => fetch(url, init),
            page: location.href,
            now: () => Date.now(),
            save: () => {
              // Nothing to save before the first island is started.
              if (store.get(KEYS.save) !== null) this.save();
              return store.safe();
            },
            reload: () => location.reload(),
          }),
        ),
      onToggleMotion: () => this.applySettings({ ...this.settings, reduceMotion: !this.settings.reduceMotion }),
      onRotate: () => this.rotate(),
      onTurnView: (dir) => this.stage.turn(dir, !this.settings.reduceMotion),
      onDemolish: () => this.setTool(this.tool.type === 'demolish' ? { type: 'none' } : { type: 'demolish' }),
      onUndo: () => this.undo(),
      onCancel: () => (this.tool.type === 'route' ? this.finishRoute(true) : this.setTool({ type: 'none' })),
      onPlanToggle: (hubId, slot) => this.togglePlan(hubId, slot),
      onStaffOffer: (role) => {
        this.sim.offerStaff(role);
        this.offerShown = role;
        this.refreshPeople();
      },
      onHire: (role, i) => {
        const r = this.sim.hire(role, i);
        if (!r.ok) return this.hud.toast(r.reason);
        this.sfx.play('chime');
        this.hud.toast(`${r.worker.name} joins the ${ROLE_NAMES[role].toLowerCase()} team`, 'good');
        this.offerShown = null;
        this.refreshPeople();
        this.save();
      },
      onFire: (id) => {
        const w = this.sim.staff.find((x) => x.id === id);
        this.sim.fire(id);
        if (w) this.hud.toast(`${w.name} has left`, 'info');
        this.refreshPeople();
        this.save();
      },
      onAssign: (workerId, target) => this.assignStaff(workerId, target),
      onPeopleRole: (role) => {
        this.peopleRole = role;
        this.offerShown = null;
        this.refreshPeople();
      },
      onPlanOpen: (hubId) => this.focusBuilding(hubId),
      onNewIsland: () => this.newIsland(),
      onSpeed: (sp) => this.setSpeed(sp),
      onConfirm: () => this.confirm(),
      onZoom: (by) => this.stage.zoomAt(by, window.innerWidth / 2, window.innerHeight / 2, !this.settings.reduceMotion),
      onTab: (tab) => {
        // The cards are away while you place something with a finger: Build brings them back.
        if (this.touch && tab === 'none' && this.tab === 'build' && this.tool.type !== 'none') return this.putDown();
        this.putDown();
        this.setTab(tab);
      },
      onGuestDown: (id, e) => this.onGuestDown(id, e),
      onSelectStaying: (id) => this.panel.showGuest(id),
      onOfferStep: (dir) => this.stepOffer(dir),
      onOfferTake: () => this.takeOffer(),
      onStaffOverMap: (id, x, y) => this.staffOverMap(id, x, y),
      onStaffDropMap: (id, x, y) => this.staffDropMap(id, x, y),
      onAutoAssign: () => this.autoAssign(),
      onResearch: (id) => this.research(id),
      onBring: (id) => this.bring(id),
      guestGuide: () => guideHtml(this.sim),
      guestName: (g) => nameOfGuest(this.sim, g),
      guestAsk: (g, room) => askLine(this.sim, g, room),
      upgrades: (picked, open) => broughtHtml(this.sim, picked, open),
    });
    this.hud.onBusinessView = () => this.refreshBusiness();
    this.panel = new InfoPanel(hudRoot, this.sim, {
      addFloor: (id) => {
        const r = this.history.run(() => this.world.addFloor(id, this.sim.maxFloors));
        this.hud.toast(r.ok ? 'New floor: 2 more rooms' : r.reason, r.ok ? 'good' : 'bad');
      },
      addElevator: (id) => {
        const r = this.history.run(() => this.world.addElevator(id));
        this.hud.toast(r.ok ? 'Elevator installed' : r.reason, r.ok ? 'good' : 'bad');
      },
      drawRoute: (id) => this.startRoute(id),
      move: (id) => {
        const b = this.world.buildings.find((x) => x.id === id);
        if (!b) return;
        this.panel.close();
        this.setTool({ type: 'move', id, turn: 0 });
        this.hud.toast(`Moving costs ${this.world.moveCost(id).toLocaleString('en-US')} coins`, 'info');
      },
      togglePlan: (id, slot) => this.togglePlan(id, slot),
      designPrice: (design, step) => this.priceDesign(design, step),
      editDesign: (design) => this.openDesigner(design),
      updateRooms: (id) => {
        const r = this.history.run(() => this.world.updateLodge(id));
        if (r.ok) this.payFor(id, r.cost ?? 0);
        this.sfx.play(r.ok ? 'place' : 'error');
        this.hud.toast(r.ok ? 'Updated to your new design' : r.reason, r.ok ? 'good' : 'bad');
      },
      updateDesign: (design) => {
        const r = this.updateDesign(design);
        this.hud.toast(r.ok ? r.message : r.reason, r.ok ? 'good' : 'bad');
      },
      upgrade: (id) => {
        const r = this.history.run(() => this.world.upgrade(id));
        if (!r.ok) {
          this.sfx.play('error');
          return this.hud.toast(r.reason);
        }
        this.sfx.play('fanfare');
        this.hud.toast(`Welcome Center upgraded: ${this.sim.welcomeCapacity} parties on the ferry, ${this.sim.berths} special boat${this.sim.berths === 1 ? '' : 's'} a month`, 'good');
      },
      addModule: (id, kind) => {
        const r = this.history.run(() => this.world.addModule(id, kind));
        this.sfx.play(r.ok ? 'place' : 'error');
        this.hud.toast(r.ok ? `${MODULES[kind].name} added: ${MODULES[kind].blurb.toLowerCase()}` : r.reason, r.ok ? 'good' : 'bad');
      },
      removeModule: (id, kind) => {
        const r = this.history.run(() => this.world.removeModule(id, kind));
        this.sfx.play(r.ok ? 'tap' : 'error');
        this.hud.toast(r.ok ? `${MODULES[kind].name} taken off, half the price back` : r.reason, r.ok ? 'info' : 'bad');
      },
      welcome: (opt) => {
        this.sim.welcome = { ...this.sim.welcome, [opt]: !this.sim.welcome[opt] };
        this.save();
      },
      repair: (id) => {
        const r = this.history.run(() => this.world.repair(id));
        if (r.ok) this.sfx.play('place');
        this.hud.toast(r.ok ? 'Repaired: like new' : r.reason, r.ok ? 'good' : 'bad');
      },
    });
    this.sim.pauseAtNight = true;
    this.report = new NightReportView(hudRoot, {
      onStartDay: (boats, regular) => this.startDay(boats, regular),
      regulars: (chosen) => inviteHtml(this.sim, chosen),
      regularName: (id) => this.sim.regulars.find((r) => r.id === id)?.name ?? '',
      boats: (chosen) => boatCards(this.sim, chosen),
      berths: () => this.sim.berths,
      offers: () => this.sim.boatOffers.map((b) => b.id),
      goal: () => seasonLine(this.sim),
      onOffer: (accept) => {
        if (accept && this.sim.acceptOffer()) this.hud.toast('Investor on board: coins added', 'good');
        else this.sim.declineOffer();
        if (this.sim.night) this.showReport({ ...this.sim.night, offer: null });
      },
      onReview: (rv) => {
        const b = this.world.buildings.find((x) => x.id === rv.buildingId);
        if (!b) return;
        const at = this.world.rectOf(b);
        this.stage.glideTo(at.x, at.y);
        this.panel.showBuilding(b.id);
      },
    });
    this.season = new SeasonView(hudRoot, {
      sim: () => this.sim,
      onChoose: (id) => this.beginSeason(id),
      onStop: () => {
        this.save();
        this.newGame.show(true);
      },
    });
    if (this.sim.night) this.showReport(this.sim.night);
    this.goals = new GoalsView(hudRoot, () => seasonPanel(this.sim), (open) => this.hud.setGoalsOpen(open));
    this.newGame = new HomeScreen(
      hudRoot,
      this.profile,
      {
        onPlay: (c) => this.startNewGame(c),
        onContinue: () => {},
        onBuy: (id) => this.buyResearch(id),
        onChallenge: () => this.challenge.show(),
      },
      () => ({ name: this.sim.campaign?.def.name ?? 'Sandbox', when: this.sim.seasonOver ? 'a new season is waiting' : monthYear(this.world.day) }),
    );
    this.challenge = new CheckInChallenge(hudRoot, this.sfx, () => this.stage.requestRender());
    this.coach = new Coach(hudRoot, {
      state: () => this.coachState(),
      // Missions about the Main Building teach that first.
      hotel: () => (this.sim.campaign?.def.medals.bronze ?? []).some((g) => g.metric === 'mainRooms'),
      onStart: () => {
        this.coachSpeed = this.speed;
        this.setSpeed(0);
      },
      onEnd: (skipped) => {
        if (this.speed === 0 && this.coachSpeed && !this.sim.night && !this.eventCard.open) this.setSpeed(this.coachSpeed);
        if (skipped) this.hud.toast('The guide is in the ⋯ menu whenever you want it', 'info');
      },
    });
    this.interior = new InteriorEditor(hudRoot, {
      onEdit: (next, exact) => this.afterInterior(this.sim.editInterior(this.mainBuilding?.id ?? -1, next, exact)),
      onResize: (side, by) => this.afterInterior(this.sim.resizeMain(this.mainBuilding?.id ?? -1, side, by)),
      onPrice: (id, step) => {
        this.sim.setPrice(id, step);
        this.save();
      },
      onRate: (cls, design, step) => {
        if (design !== undefined) this.priceDesign(design, step);
        else this.sim.setRoomRate(cls, step);
        this.save();
        this.openInterior();
      },
      onUpdateRooms: () => {
        const r = this.sim.updateMainRooms(this.mainBuilding?.id ?? -1);
        this.afterInterior(r);
        this.hud.toast(r.ok ? `${r.done} room${r.done === 1 ? '' : 's'} updated${r.stuck ? ` · ${r.stuck} without space for the new size` : ''}` : r.reason, r.ok ? 'good' : 'bad');
      },
      onDesigner: () => {
        this.interior.close();
        this.backToMain = true;
        this.openDesigner();
      },
      onClose: () => undefined,
    });
    this.designer = new RoomDesigner(hudRoot, {
      save: (draft) => {
        const r = this.history.run(() => this.world.saveDesign(draft));
        if (!r.ok) return r;
        this.save();
        this.designer.refresh(this.designerView());
        const older = r.changed && draft.id !== undefined ? this.sim.designUpdates(r.design!.id) : null;
        const n = older ? older.rooms + older.stuck : 0;
        return { ok: true, id: r.design!.id, message: n ? `Saved. ${n} room${n === 1 ? '' : 's'} can be updated` : 'Saved: find it in Build, Rooms' };
      },
      remove: (id) => {
        const r = this.history.run(() => this.world.deleteDesign(id));
        if (!r.ok) return r;
        this.designer.refresh(this.designerView());
        return { ok: true, message: 'Design deleted' };
      },
      update: (id) => {
        const r = this.updateDesign(id);
        this.designer.refresh(this.designerView());
        return r;
      },
      onClose: () => {
        if (this.backToMain) this.openInterior();
        this.backToMain = false;
        this.stage.requestRender();
      },
    });
    this.eventCard = new EventCard(
      hudRoot,
      () => this.world.money,
      (i) => this.answerEvent(i),
    );
    let warned = false;
    store.onFail = () => {
      if (warned) return;
      warned = true;
      this.hud.toast("Can't save on this device (storage full or private mode): progress will be lost on reload", 'info');
    };
    this.certificate = document.createElement('div');
    this.certificate.className = 'report-backdrop certificate';
    this.certificate.hidden = true;
    this.certificate.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-keep]')) {
        this.certificate.hidden = true;
        // Back to the speed the player had before the medal (unless the night report is up).
        if (this.milestone && this.milestone.speed > 0 && !this.sim.night) this.setSpeed(this.milestone.speed);
        this.milestone = null;
      }
      if (t.closest('[data-new]')) {
        this.certificate.hidden = true;
        this.milestone = null;
        this.newGame.show(true, !Coach.seen);
      }
    });
    hudRoot.appendChild(this.certificate);
    this.attachCampaign();
    this.sim.on((e) => this.onSimEvent(e));
    this.world.onMoney(() => this.onMoneyChange());
    this.stage.onFrame((dt) => this.frame(dt));
    this.setSpeed(1);
    this.world.onChange(() => this.onWorldChange());
    this.onWorldChange();
    this.setTool({ type: 'none' });
    this.setTab('none');
    this.applySettings(this.settings);
    this.bindInput(canvas);
    this.refreshResearch(true);
    this.refreshRatings();
    this.weatherView.setSky(this.sim.sky, true);
    this.refreshSky();
    if (simLoaded && this.sim.event) this.showEvent(this.sim.event);
    if (!simLoaded) {
      this.setSpeed(0);
      this.newGame.show(false, !Coach.seen);
    }
    // Leaving: save now, with a copy the browser keeps even if the database is still writing.
    const leave = () => {
      if (store.get(KEYS.save) !== null) this.save();
      store.closing();
    };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', () => document.hidden && leave());
    if (discarded) this.hud.toast('The island is bigger now: an old prototype save was replaced', 'info');
    else if (note) this.hud.toast(note, 'info');
  }

  // ---------- clock ----------

  setSpeed(sp: Speed): void {
    this.speed = sp;
    this.hud.setSpeed(sp);
    this.stage.requestRender();
  }

  /** Per animation frame: advance the fixed-tick sim, then move the views. */
  private frame(dt: number): boolean {
    // The Main Building's editor fills the screen: time waits, and nothing is drawn behind it.
    if (this.interior.open || this.designer.open || this.challenge.open) return false;
    if (this.panKeys.size) this.panByKeys(dt);
    if (this.fling) {
      const f = this.fling;
      const r = this.stage.canvas.getBoundingClientRect();
      const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
      this.stage.panScreen(cx, cy, cx + f.x * dt, cy + f.y * dt);
      const slow = Math.exp(-5 * dt);
      this.fling = Math.hypot(f.x, f.y) * slow < 25 ? null : { x: f.x * slow, y: f.y * slow };
    }
    if (this.speed > 0) {
      this.tickAcc += dt * this.speed;
      let steps = 0;
      while (this.tickAcc >= TICK && steps < 40) {
        this.sim.step();
        this.tickAcc -= TICK;
        steps++;
      }
      if (steps === 40) this.tickAcc = 0; // tab was asleep: don't try to catch up
      this.sinceSave += dt;
      if (this.sinceSave >= AUTOSAVE_SECONDS) this.save();
    }
    const alpha = this.speed > 0 ? this.tickAcc / TICK : 1;
    this.guestView.update(alpha, this.speed > 0 ? dt : 0);
    const tripsMoving = this.activityView.update(this.speed > 0 ? dt : 0);
    if (this.tab === 'plan' && performance.now() - this.planRefresh > 500) this.refreshPlan();
    this.ferryView.update(this.speed > 0 ? dt : 0);
    this.flushRoomPops();
    this.badges.rescale();
    this.flags.rescale();
    if (performance.now() - this.badgesAt > 300) this.refreshBadges();
    // Both must run every frame (|| would skip the view while coins are popping).
    const coinsMoving = this.coinPops.update(dt * Math.max(this.speed, 1));
    const viewMoving = this.view.update(dt);
    this.guestView.umbrellas = this.weatherView.raining;
    const skyMoving = this.weatherView.update(this.speed > 0 ? dt : 0);
    const popping = coinsMoving || viewMoving || tripsMoving || (skyMoving && this.speed > 0);
    this.panel.update(performance.now());
    this.hud.setClock(this.world.day, this.sim.clockText, this.sim.onIsland);
    this.updateLight();
    this.refreshSky();
    this.hud.setRating(this.sim.rating);
    this.goals.update(performance.now());
    this.hud.setSeason(seasonChip(this.sim));
    this.refreshResearch();
    const queue = this.sim.queue;
    this.hud.setQueue(queue);
    if (this.tab === 'guests') {
      this.hud.setStaying(this.stayingRows());
      this.hud.setWay(wayHtml(this.sim));
    }
    this.followQueue(queue.length);
    return this.speed > 0 || popping || !!this.fling || this.idling(dt);
  }

  /** While paused the sea and palms keep moving at a gentle 20 frames a second, until you've been away a minute. */
  private idling(dt: number): boolean {
    if (this.settings.reduceMotion || this.newGame.open || performance.now() - this.lastInput > 60000) return false;
    this.idle += dt;
    if (this.idle < 1 / 20) return false;
    this.idle = 0;
    return true;
  }

  /** Move the view with the held pan keys: up the screen, down, left and right. */
  private panByKeys(dt: number): void {
    let sx = 0;
    let sy = 0;
    for (const k of this.panKeys) {
      sx += PAN_KEYS[k]?.[0] ?? 0;
      sy += PAN_KEYS[k]?.[1] ?? 0;
    }
    if (!sx && !sy) return;
    const speed = 900 * dt; // screen pixels a second
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    this.stage.panScreen(cx, cy, cx - sx * speed, cy - sy * speed);
  }

  /** Parties with a room, for the Guests sheet's Staying list. */
  private stayingRows(): Array<{ guest: Guest; room: string; mood: number }> {
    const rows: Array<{ guest: Guest; room: string; mood: number }> = [];
    for (const g of this.sim.guests) {
      if (g.roomId === null || g.leaving || g.state === 'gone') continue;
      const b = this.world.buildings.find((x) => x.id === g.roomId);
      rows.push({ guest: g, room: b ? this.world.nameOf(b) : '', mood: g.satisfaction });
    }
    return rows.sort((a, b) => a.guest.nightsLeft - b.guest.nightsLeft || a.guest.id - b.guest.id);
  }

  /** A night's room money: one coin over each room building that earned it. */
  private flushRoomPops(): void {
    if (!this.roomPops.size) return;
    for (const [id, amount] of this.roomPops) {
      const b = this.world.buildings.find((x) => x.id === id);
      if (!b || amount <= 0) continue;
      this.popCoins(b, amount);
    }
    this.roomPops.clear();
  }

  /** A coin label over a building. */
  private popCoins(b: Building, amount: number): void {
    const at = this.world.rectOf(b);
    const body = b.parentId !== undefined ? (this.world.building(b.parentId) ?? b) : b;
    this.coinPops.spawn(at.x, at.y, amount, this.view.floorOf(body) + 0.5 * ((body.floors ?? 1) - 1));
  }

  /** Room badges (Pass 6): who's staying in each room building and its condition. */
  private refreshBadges(): void {
    this.badgesAt = performance.now();
    this.refreshFlags();
    this.badges.update(
      this.world.buildings
        .filter((b) => (this.sim.isRoom(b) && b.parentId === undefined) || (b.kind === 'mainBuilding' && this.asRoom(b)))
        .map((b) => {
          const at = this.world.rectOf(b);
          // The Main Building shows all its bedrooms as one, above its roof.
          const rooms = b.kind === 'mainBuilding' ? this.world.wingsOf(b.id).filter((x) => HOTEL_KINDS.includes(x.kind)) : [b];
          return {
            id: b.id,
            x: at.x,
            z: at.y,
            top: this.view.floorOf(b) + (b.kind === 'mainBuilding' ? 1.3 : 1.15) + 0.58 * ((b.floors ?? 1) - 1),
            occupied: rooms.reduce((n, x) => n + this.sim.occupancy(x.id), 0),
            capacity: rooms.reduce((n, x) => n + this.sim.capacity(x), 0),
            condition: conditionOf(b),
          };
        }),
    );
  }

  /** Red signs where no path leads, and arrows where a room's design has changed (Pass 13). */
  private refreshFlags(): void {
    const flags: MapFlag[] = [];
    for (const b of this.world.buildings) {
      if (b.parentId !== undefined) continue;
      const kind = !this.world.hasPath(b) ? 'path' : this.world.outdated(b) ? 'update' : null;
      if (!kind) continue;
      const at = this.world.rectOf(b);
      const rooms = this.sim.isRoom(b) || (b.kind === 'mainBuilding' && !!this.asRoom(b));
      flags.push({ id: b.id, kind, x: at.x, z: at.y, raised: rooms, top: this.view.floorOf(b) + (b.kind === 'mainBuilding' ? 1.3 : rooms ? 1.15 : 0.95) + 0.58 * ((b.floors ?? 1) - 1) });
    }
    this.flags.update(flags);
  }

  /** Day and night: scene lights, glowing windows and the HUD's sky tint. */
  private updateLight(): void {
    const before = this.stage.night;
    this.stage.setTimeOfDay(this.sim.night ? 24 * 60 : this.sim.minutes);
    const n = this.stage.night;
    if (n === before && this.lightInit) return;
    this.lightInit = true;
    setWindowGlow(n);
    document.documentElement.style.setProperty('--night', n.toFixed(2));
  }

  private coachState(): CoachState {
    const w = this.world;
    const b = w.buildings;
    const count = (f: (x: Building) => boolean) => b.reduce((n, x) => n + (f(x) ? 1 : 0), 0);
    const subject = this.panel.subject;
    const shown = subject?.kind === 'building' ? w.building(subject.id) : undefined;
    return {
      paths: w.pathTiles().length,
      rooms: count((x) => BUILDINGS[x.kind].family === 'rooms' && x.kind !== 'mainBuilding'),
      hotel: this.mainBuilding ? 1 : 0,
      food: count((x) => BUILDINGS[x.kind].family === 'food'),
      fun: count((x) => BUILDINGS[x.kind].family === 'fun'),
      decor: count((x) => !!BUILDINGS[x.kind].decor),
      ...this.coachCounts,
      night: !!this.sim.night,
      topics: this.sim.researchNodes.filter((n) => n.status.state === 'done').length,
      prices: JSON.stringify([this.sim.roomRates, w.designs.map((d) => d.price)]),
      designs: w.designs.reduce((n, d) => n + d.v, 0),
      older: b.reduce((n, x) => n + (x.parentId === undefined ? w.outdated(x) : 0), 0),
      tab: this.tab,
      view: this.hud.businessView,
      ...this.hud.openPops,
      goals: this.goals.isOpen,
      roomPanel: !!shown && BUILDINGS[shown.kind].family === 'rooms' && shown.kind !== 'mainBuilding',
      designer: this.designer.open,
      edited: this.designer.open && this.designer.edited,
      editor: this.designer.open || this.interior.open,
      hasResearch: this.sim.progression,
      hasGoals: true,
    };
  }

  private onSimEvent(e: SimEvent): void {
    if (e.type === 'review' || e.type === 'night') this.refreshRatings();
    if (e.type === 'ferryDocked' && e.guests > 0) this.coachCounts.arrivals++;
    if (e.type === 'checkedIn') this.coachCounts.checkIns++;
    if (e.type === 'night') this.coachCounts.nights++;
    if (e.type === 'heart') this.coachCounts.hearts++;
    switch (e.type) {
      case 'ferryArriving':
        this.sfx.play('horn');
        return this.hud.toast('The ferry is coming in', 'info');
      case 'ferryDocked':
        if (e.guests === 0) return;
        this.setTab('guests');
        if (e.boat) {
          const b = boatDef(e.boat)!;
          this.sfx.play('chime');
          return this.hud.toast(`${b.icon} ${b.name} is here: ${e.guests} parties${b.wish ? `. They ask: ${wishText(b.wish)}` : ''}`, 'good');
        }
        return this.hud.toast(`${e.guests} ${e.guests === 1 ? 'party' : 'parties'} arrived: drag them to rooms`, 'good');
      case 'gaveUp': {
        if (this.selectedGuest === e.guestId) this.selectNextGuest();
        // One toast per wave of departures, not one per party.
        const now = performance.now();
        if (now - this.gaveUpToast > 4000) this.hud.toast('A party gave up waiting and is heading home');
        this.gaveUpToast = now;
        return;
      }
      case 'roomPaid':
        this.roomPops.set(e.buildingId, (this.roomPops.get(e.buildingId) ?? 0) + e.amount);
        return;
      case 'purchase': {
        const b = this.world.buildings.find((x) => x.id === e.buildingId);
        if (!b) return;
        this.sfx.play('coin');
        return this.popCoins(b, e.amount);
      }
      case 'heart':
        this.sfx.play('coin');
        return this.hud.toast(`♥ ${GUEST_TYPES[e.guestType].name} went home happy: you have ${e.have}`, 'good');
      case 'newRegular': {
        const r = e.regular;
        this.saveProfile();
        this.sfx.play('fanfare');
        return this.hud.celebrate(`💌 ${r.name} loved it here!`, `A new regular: ${TRAITS[r.trait].name.toLowerCase()}. Invite them any time`, true);
      }
      case 'regularLeft': {
        const r = e.regular;
        this.saveProfile();
        if (!e.pleased) return this.hud.toast(`${r.name} went home without what they asked for: ${TRAITS[r.trait].ask}`);
        this.sfx.play('chime');
        return this.hud.celebrate(`${TRAITS[r.trait].icon} ${r.name} had a great stay`, `Their thanks: ${TRAITS[r.trait].gift}`, false);
      }
      case 'seasonGoal': {
        this.profile.awardSeason(e.xp);
        this.saveProfile();
        this.sfx.play('fanfare');
        return this.hud.celebrate(e.stars === 1 ? `${e.goal.icon} Season goal reached!` : '★★ Second star!', `${e.goal.name} · +${e.xp} XP`, true);
      }
      case 'promiseKept': {
        const b = boatDef(e.boat)!;
        return this.hud.celebrate(`${b.icon} ${b.name}: promise kept!`, `+${e.coins} coins and ${THANKS} hearts`, true);
      }
      case 'checkedIn':
        if (e.auto) this.sfx.play('chime');
        else {
          // The better the match, the higher it rings; perfect ones in a row climb (Pass 17).
          this.matchRun = e.score >= 90 ? this.matchRun + 1 : 0;
          this.sfx.match(Math.round((e.score - 45) / 6), e.score >= 90, this.matchRun);
        }
        if (this.selectedGuest === e.guestId) this.selectNextGuest();
        else if (this.selectedGuest !== null) this.showRoomMarks();
        return;
      case 'night':
        this.selectGuest(null);
        this.showReport(e.report);
        this.save();
        return;
      case 'newDay':
        this.hud.toast(`${monthYear(e.day)}: the ferry docks early in the month`, 'info');
        this.save(true);
        return;
      case 'sky':
        this.weatherView.setSky(e.sky);
        if (e.sky === 'rain' || e.sky === 'storm' || e.sky === 'heat') this.hud.toast(`${SKY_ICONS[e.sky]} ${SKY_NAMES[e.sky]}: ${SKY_TIPS[e.sky].toLowerCase()}`, 'info');
        return;
      case 'stormDamage':
        this.sfx.play('error');
        return this.hud.toast(`The storm battered ${e.buildings} building${e.buildings === 1 ? '' : 's'}: maintenance staff will patch them up`);
      case 'islandEvent':
        this.showEvent(e.event);
        return;
    }
  }

  private research(id: string): void {
    const r = this.sim.researchTopic(id);
    if (!r.ok) {
      this.sfx.play('error');
      return this.hud.toast(r.reason);
    }
    this.saveProfile();
    this.refreshResearch(true);
    this.sfx.play('chime');
    const node = this.sim.researchNodes.find((n) => n.node.id === id)?.node;
    if (isUpgrade(id) && this.sim.brought) return this.hud.celebrate('New upgrade', `${upgradeNode(id).name}: ${this.sim.canBring.includes(id) ? 'there’s a place for it here' : 'bring it to your next resort'}`, false);
    this.hud.celebrate('Research done', node ? (node.unlocks.length ? `${node.name}: ready to build` : `${node.name}: ${node.blurb}`) : '', false);
  }

  /** An upgrade takes an empty place here, for good. */
  private bring(id: string): void {
    const r = this.sim.bring(id);
    this.sfx.play(r.ok ? 'chime' : 'error');
    if (!r.ok) return this.hud.toast(r.reason);
    this.profile.brought = [...this.sim.brought!];
    this.saveProfile();
    this.refreshResearch(true);
    this.save();
    this.hud.celebrate(upgradeNode(id).name, `${upgradeNode(id).blurb}`, false);
  }

  /** The ratings popover: after reviews, at night, and on a new game or load. */
  private refreshRatings(): void {
    this.hud.setRatings(this.sim.ratings, this.sim.maintenance);
  }

  /** Research cards and build locks change only with points, rating or a finished topic. */
  private refreshResearch(force = false): void {
    const r = this.sim.research;
    const key = `${r.points}|${this.sim.rating.toFixed(2)}|${this.sim.progression}|${this.sim.researchNodes.filter((n) => n.status.state === 'done').length}`;
    if (!force && key === this.researchKey) return;
    this.researchKey = key;
    this.sim.appealUpgrades();
    this.hud.setResearch(r.points, this.sim.researchNodes);
    this.hud.refreshUpgrades();
    this.updateLocks();
  }

  private applySettings(s: Settings): void {
    this.settings = s;
    this.sfx.enabled = s.sound;
    document.documentElement.classList.toggle('reduce-motion', s.reduceMotion);
    this.coinPops.reduceMotion = s.reduceMotion;
    this.view.reduceMotion = this.view.still = this.weatherView.still = s.reduceMotion;
    this.hud.setSettings(s.sound, s.reduceMotion);
    store.set(KEYS.settings, JSON.stringify(s));
  }

  private updateLocks(): void {
    for (const k of BUILDING_KINDS) {
      const g = this.sim.buildGate(k);
      this.hud.setLocked(k, g.ok ? null : g.reason);
    }
    this.refreshDesigns();
  }

  // ---------- weather and island events (Pass 9) ----------

  private showReport(r: NightReport): void {
    const s = this.sim.weather(this.world.day + 1).sky;
    this.report.forecast = [this.sim.festival(this.world.day + 1) ? '🎪 Festival' : '', s === 'sun' ? '' : `${SKY_ICONS[s]} ${SKY_NAMES[s]}`].filter(Boolean).join(' · ');
    // A season ends (or there is none yet): the review and the next goal come first.
    if (!this.sim.season.goal || this.sim.seasonOver) return this.season.show();
    this.report.show(r);
  }

  /** The goal is chosen: on to the month's report, or into a new resort. */
  private beginSeason(id: string): void {
    this.sim.chooseGoal(id);
    this.sfx.play('chime');
    this.save();
    if (this.sim.night) return this.showReport(this.sim.night);
    this.setSpeed(1);
  }

  private refreshSky(): void {
    const sky = this.sim.night ? 'sun' : this.sim.sky;
    const say = (s: Sky) => ({ icon: SKY_ICONS[s], name: SKY_NAMES[s], tip: SKY_TIPS[s] });
    const d = this.world.day;
    this.hud.setSky(
      say(sky),
      [d, d + 1, d + 2].map((m, i) => {
        const w = say(this.sim.weather(m).sky);
        return { when: i ? monthName(m) : 'This month', ...w, name: this.sim.festival(m) ? `${w.name} · 🎪 Festival` : w.name };
      }),
    );
  }

  private eventSpeed: Speed = 1;

  private showEvent(e: IslandEvent): void {
    if (this.speed > 0) this.eventSpeed = this.speed;
    this.setSpeed(0);
    this.setTool({ type: 'none' });
    this.sfx.play('chime');
    this.eventCard.show(e);
  }

  private answerEvent(i: number): void {
    const r = this.sim.answerEvent(i);
    if (!r.ok) {
      this.sfx.play('error');
      return this.hud.toast(r.reason);
    }
    this.eventCard.hide();
    this.sfx.play(r.won ? 'chime' : 'error');
    this.hud.toast(r.outcome.say, r.won ? 'good' : 'bad');
    if (!this.sim.night) this.setSpeed(this.eventSpeed);
    this.save();
  }

  private startDay(boats: string[] = [], regular: number | null = null): void {
    // A sea captain's gift goes to the boat that costs most.
    const cost = (id: string) => Object.values(boatDef(id)?.cost ?? {}).reduce((a, b) => a + b, 0);
    for (const id of [...boats].sort((a, b) => cost(b) - cost(a))) if (this.sim.bookBoat(id).ok) this.coachCounts.boats++;
    if (regular !== null && this.sim.invite(regular).ok) this.saveProfile();
    this.report.hide();
    this.sim.startDay();
    if (this.speed === 0 && !this.eventCard.open) this.setSpeed(1);
  }

  // ---------- check-in (M3) ----------

  setTab(tab: Tab): void {
    this.tab = tab;
    this.hud.setTab(tab);
    if (tab === 'plan') this.refreshBusiness();
    // Sheets and the side panel share the screen on phones: one at a time.
    if (tab !== 'none' && window.innerWidth < 700) this.panel.close();
    if (tab === 'guests') {
      if (this.tool.type !== 'none') this.setTool({ type: 'none' });
      const first = this.sim.queue[0];
      if (this.selectedGuest === null && first) this.selectGuest(first.id);
      this.revealOffer();
      this.hud.setHint(this.sim.queue.length ? GUEST_HINT : '');
    } else {
      this.selectGuest(null);
      this.hud.setHint(this.toolHint());
    }
    if (tab !== 'none') this.goals.toggle(false);
    if (tab !== 'build' && tab !== 'none' && this.tool.type !== 'none') this.setTool({ type: 'none' });
  }

  selectGuest(id: number | null): void {
    if (id !== this.selectedGuest) this.offerAt = 0;
    this.selectedGuest = id;
    this.hud.setSelectedGuest(id);
    this.guestView.setSelected(id);
    if (id === null) {
      this.view.clearRoomMarks();
      this.hud.setOffer(null, null);
    } else this.showRoomMarks();
    this.stage.requestRender();
  }

  /** Keep the Guests tab pointing at someone while people are waiting. */
  private followQueue(waiting: number): void {
    if (this.tab !== 'guests' || this.cardDrag) return;
    const sel = this.selectedGuest;
    if (sel !== null && !this.sim.queue.some((g) => g.id === sel)) return this.selectNextGuest();
    if (sel === null && waiting > 0) {
      this.selectGuest(this.sim.queue[0].id);
      this.hud.setHint(GUEST_HINT);
    }
  }

  /** After placing someone, move straight on to the next card (or back to building when done). */
  private selectNextGuest(): void {
    const next = this.sim.queue[0];
    if (next) return this.selectGuest(next.id);
    this.selectGuest(null);
    if (this.tab === 'guests') this.setTab('none');
  }

  private markTone(score: number): HighlightTone {
    return { great: 'ok', ok: 'warn', poor: 'bad' }[verdictOf(score)] as HighlightTone;
  }

  /** Light up every room with how well it suits the selected party. */
  private showRoomMarks(at?: Building | null): void {
    const g = this.selectedGuest !== null ? this.sim.guest(this.selectedGuest) : undefined;
    if (!g) return this.view.clearRoomMarks();
    const marks: RoomMark[] = [];
    const target = at === undefined ? this.offers()[this.offerAt]?.room : at;
    const faces = target ? this.neighbourFaces(g, target) : new Map<number, RoomMark>();
    for (const b of this.world.buildings) {
      const face = faces.get(b.id);
      if (face) {
        marks.push(face);
        continue;
      }
      // The Main Building shows its best free bedroom for them.
      const room = b.parentId === undefined ? this.asRoom(b) : null;
      if (!room) continue;
      if (!this.sim.hasVacancy(room)) marks.push({ id: b.id, tone: 'info', label: 'Full', floors: b.floors });
      else {
        const { score } = this.sim.match(g, room);
        marks.push({ id: b.id, tone: this.markTone(score), label: `${VERDICTS[verdictOf(score)].icon} ${score}${this.wishMark(g, room)}`, floors: b.floors });
      }
    }
    this.view.showRoomMarks(marks);
    if (at === undefined) this.showOffer();
    this.markedRoom = target?.id ?? null;
  }

  /** A room with what a boat or a regular asked for carries their sign, so you see where to look. */
  private wishMark(g: Guest, room: Building): string {
    const r = this.sim.regularOf(g);
    if (r && this.sim.suits(g, room)) return ` ${TRAITS[r.trait].icon}✓`;
    return !r && this.sim.pleases(g, room) ? ` ${boatDef(g.boat)!.icon}✓` : '';
  }

  /** The room whose neighbours are showing how they'd feel. */
  private markedRoom: number | null = null;

  /** The neighbours smile or frown at whoever is about to move in (Pass 18). */
  private neighbourFaces(g: Guest, room: Building): Map<number, RoomMark> {
    const out = new Map<number, RoomMark>();
    if (!this.sim.hosting || room.parentId !== undefined || !this.sim.hasVacancy(room)) return out;
    for (const o of this.sim.neighboursOf(room, g.id)) {
      const p = this.sim.getOn(g.type, o.type);
      if (!p || o.roomId === room.id) continue;
      const b = this.world.building(o.roomId!);
      const had = out.get(o.roomId!);
      if (b && (!had || p < 0)) out.set(b.id, { id: b.id, tone: p > 0 ? 'ok' : 'bad', label: `${p > 0 ? '😊' : '😠'} ${GUEST_TYPES[o.type].name}`, floors: b.floors, face: true });
    }
    return out;
  }

  /** Pointing at another room: its neighbours have their say instead. */
  private faceRoom(room: Building | null = null): void {
    if ((room?.id ?? null) !== this.markedRoom) this.showRoomMarks(room);
    this.view.focusRoomMark(room?.parentId ?? room?.id ?? null);
  }

  /** Free rooms for the picked party, best first; alike rooms count once. */
  private offers(): Array<{ room: Building; match: Match }> {
    const g = this.selectedGuest !== null ? this.sim.guest(this.selectedGuest) : undefined;
    if (!g || !this.sim.queue.includes(g)) return [];
    const seen = new Set<string>();
    return this.world.buildings
      .filter((b) => this.sim.hasVacancy(b))
      .map((room) => ({ room, match: this.sim.match(g, room) }))
      .sort((a, b) => b.match.score - a.match.score)
      .filter((o) => {
        const key = `${o.room.kind}|${o.room.design?.id ?? ''}|${o.match.notes.map((n) => n.text + n.points).join()}`;
        return !seen.has(key) && !!seen.add(key);
      });
  }

  private showOffer(): void {
    const g = this.selectedGuest !== null ? this.sim.guest(this.selectedGuest) : undefined;
    const waiting = !!g && this.sim.queue.includes(g);
    const all = this.offers();
    this.offerAt = Math.max(0, Math.min(this.offerAt, all.length - 1));
    const o = all[this.offerAt];
    this.hud.setOffer(waiting ? g : null, o ? { room: o.room, name: this.world.nameOf(o.room), tier: this.sim.roomTier(o.room), match: o.match, at: this.offerAt, of: all.length } : null);
    this.view.focusRoomMark(o ? (o.room.parentId ?? o.room.id) : null);
  }

  private stepOffer(dir: 1 | -1): void {
    this.offerAt = Math.max(0, Math.min(this.offers().length - 1, this.offerAt + dir));
    this.showRoomMarks();
    this.revealOffer();
  }

  /** Slide the view over if the offered room is off screen or under the sheet. */
  private revealOffer(): void {
    const room = this.offers()[this.offerAt]?.room;
    const b = room && (room.parentId !== undefined ? this.world.building(room.parentId) : room);
    if (!b) return;
    const r = this.world.rectOf(b);
    const box = this.stage.canvas.getBoundingClientRect();
    const v = new Vector3(r.x, this.view.floorOf(b), r.y).project(this.stage.camera);
    const x = box.left + ((v.x + 1) / 2) * box.width;
    const y = box.top + ((1 - v.y) / 2) * box.height;
    const floor = this.hud.sheetTop;
    if (x > box.left + 60 && x < box.right - 60 && y > box.top + 170 && y < floor - 20) return;
    const to = this.pointAt(box.left + box.width / 2, (box.top + 100 + floor) / 2 + 30);
    if (to) this.stage.glideTo(this.stage.target.x + r.x - to.x, this.stage.target.z + r.y - to.y);
  }

  private takeOffer(): void {
    const o = this.offers()[this.offerAt];
    if (o && this.selectedGuest !== null) this.tryCheckIn(this.selectedGuest, o.room.id);
  }

  /** Room under a screen point, if any. */
  private roomAt(clientX: number, clientY: number) {
    const hit = this.asRoom(this.buildingUnder(clientX, clientY));
    if (hit) return hit;
    // Near enough counts: people aim at the badge over the roof, and fingers cover the room.
    let best: Building | undefined;
    let near = 48;
    for (const b of this.world.buildings) {
      const room = this.asRoom(b);
      if (!room || b.parentId !== undefined) continue;
      const r = this.world.rectOf(b);
      const v = new Vector3(r.x, this.view.floorOf(b) + 0.9, r.y).project(this.stage.camera);
      const box = this.stage.canvas.getBoundingClientRect();
      const d = Math.hypot(box.left + ((v.x + 1) / 2) * box.width - clientX, box.top + ((1 - v.y) / 2) * box.height - clientY);
      if (d < near) {
        near = d;
        best = room;
      }
    }
    return best;
  }

  private onGuestDown(id: number, e: PointerEvent): void {
    if (this.tool.type !== 'none') this.setTool({ type: 'none' });
    this.selectGuest(id);
    this.cardDrag = { id, sx: e.clientX, sy: e.clientY, moved: false };
  }

  private dragCardTo(e: PointerEvent, canvas: HTMLCanvasElement): void {
    const d = this.cardDrag;
    if (!d) return;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > TAP_SLOP) d.moved = true;
    if (!d.moved) return;
    // The sheet makes way, so the rooms show.
    this.hud.setDraggingGuest(true);
    const g = this.sim.guest(d.id);
    const room = document.elementFromPoint(e.clientX, e.clientY) === canvas ? this.roomAt(e.clientX, e.clientY) : null;
    this.faceRoom(room ?? null);
    if (!g) return this.hud.hideChip();
    if (!room) return this.hud.showChip('Drop on a room', 'info', e.clientX, e.clientY);
    if (!this.sim.hasVacancy(room)) return this.hud.showChip('Full', 'bad', e.clientX, e.clientY);
    const m = this.sim.match(g, room);
    // The verdict by the finger, the reasons out of the way at the top: the neighbours' faces stay in view.
    const v = VERDICTS[verdictOf(m.score)];
    this.hud.showChip(`${v.icon} ${v.name} ${m.score}`, this.markTone(m.score), e.clientX, e.clientY, [askLine(this.sim, g, room), this.matchText(m).split(': ').slice(1).join(': ')].filter(Boolean).join(' · '));
  }

  private matchText(m: Match): string {
    const v = VERDICTS[verdictOf(m.score)];
    return `${v.icon} ${v.name} ${m.score}: ${m.notes.map((n) => `${n.text} ${n.points > 0 ? '+' : '−'}${Math.abs(n.points)}`).join(' · ')}`;
  }

  /** Pointing at a room with a party picked says how it would suit them (mouse only). */
  private hoverRoom(x: number, y: number): void {
    const g = this.selectedGuest !== null ? this.sim.guest(this.selectedGuest) : undefined;
    const room = g && this.sim.queue.includes(g) ? this.asRoom(this.buildingUnder(x, y)) : null;
    if (!g || !room) return this.hud.hideChip();
    this.faceRoom(room);
    if (!this.sim.hasVacancy(room)) return this.hud.showChip('Full', 'bad', x, y);
    const m = this.sim.match(g, room);
    this.hud.showChip(this.matchText(m), this.markTone(m.score), x, y);
  }

  private dropCard(e: PointerEvent, canvas: HTMLCanvasElement): void {
    const d = this.cardDrag;
    this.cardDrag = null;
    // Looked up before the sheet comes back over the map.
    const room = d?.moved && document.elementFromPoint(e.clientX, e.clientY) === canvas ? this.roomAt(e.clientX, e.clientY) : null;
    this.hud.setDraggingGuest(false);
    this.hud.hideChip();
    this.view.focusRoomMark(null);
    if (d && !d.moved) this.revealOffer();
    if (!d || !d.moved) return; // a tap: the card stays selected, tap a room next
    if (room) this.tryCheckIn(d.id, room.id);
    // Nobody moved in: back to the best offer.
    if (this.selectedGuest === d.id) this.showRoomMarks();
  }

  private tryCheckIn(guestId: number, roomId: number): void {
    const r = this.sim.checkIn(guestId, roomId);
    if (!r.ok) {
      this.sfx.play('error');
      return this.hud.toast(r.reason);
    }
    const v = verdictOf(r.score);
    this.hud.hideChip();
    this.hud.toast(`Checked in · ${VERDICTS[v].icon} ${VERDICTS[v].name} ${r.score}`, v === 'poor' ? 'bad' : 'good');
  }

  private autoAssign(): void {
    if (!this.sim.hasFrontDesk) return this.hud.toast('Build a Front Desk to auto-assign guests');
    const n = this.sim.autoCheckInAll();
    const left = this.sim.queue.length;
    if (n === 0) this.hud.toast(left ? 'No free rooms. Build more Basic Rooms!' : 'No one is waiting');
    else this.hud.toast(`Auto-assigned ${n}${left ? `, ${left} still waiting (no free rooms)` : ''}`, 'good');
  }

  // ---------- tools ----------

  /** Another menu was opened: stop whatever was being built. */
  private putDown(): void {
    if (this.tool.type !== 'none') this.setTool({ type: 'none' });
  }

  setTool(t: Tool): void {
    if (this.tool.type === 'route' && t.type !== 'route') this.activityView.setDraft([], [], true, null);
    if (t.type === 'route') {
      this.panel.close();
      if (this.tab !== 'none') this.setTab('none');
    } else if (t.type === 'move') {
      if (this.tab !== 'none') this.setTab('none');
    } else if (t.type !== 'none' && this.tab !== 'build') this.setTab('build');
    this.tool = t;
    this.ghostAt = null;
    this.ghost = null;
    this.stroke = null;
    this.mainDraw = this.oldWalls = null;
    this.grab = this.wallGrab = this.pathPlan = this.plotPick = null;
    this.marks.clear();
    this.view.hideGhost();
    this.view.setGridVisible(t.type !== 'none');
    this.view.setLandMode(t.type === 'land');
    this.view.setBeachMode(t.type === 'beach' || (t.type === 'build' && zoneOf(t.kind) === 'beach'));
    const active: TrayItem | 'demolish' | null =
      t.type === 'build'
        ? t.design !== undefined
          ? `design:${t.design}`
          : t.kind
        : t.type === 'path'
          ? 'path'
          : t.type === 'land'
            ? 'land'
            : t.type === 'demolish'
              ? 'bulldoze'
              : null;
    this.hud.setActive(t.type === 'route' ? 'route' : t.type === 'move' ? 'route' : active, t.type === 'build' || t.type === 'move');
    this.hud.setPlacing(this.touch && t.type !== 'none');
    this.hud.setHint(this.toolHint());
    if (t.type === 'route') this.drawDraft();
    // With fingers, the building is there from the start: you only move it.
    if (this.touch && ((t.type === 'build' && t.kind !== 'mainBuilding') || t.type === 'move')) {
      const m = t.type === 'move' ? this.world.building(t.id) : undefined;
      const at = m ? this.world.rectOf(m) : this.middle();
      if (at) this.previewBuild({ x: at.x, y: at.y });
    }
    this.refreshConfirm();
  }

  private toolHint(): string {
    const t = this.tool;
    if (t.type === 'build' && t.kind === 'mainBuilding') return `Drag from corner to corner to draw the walls${this.touch ? ' · two fingers move the map' : ' · R turns them'}`;
    return (this.touch && TOUCH_HINTS[t.type]) || HINTS[t.type];
  }

  /** The point of the map in the middle of the screen. */
  private middle(): Pt | null {
    const r = this.stage.canvas.getBoundingClientRect();
    return this.pointAt(r.left + r.width / 2, r.top + r.height * 0.46);
  }

  // ---------- fingers: choose first, then confirm ----------

  /** The Build button: what it would do now, or hidden while there's nothing to say yes to. */
  private refreshConfirm(): void {
    const t = this.tool;
    const n = (v: number) => v.toLocaleString('en-US');
    if (!this.touch) return this.hud.setConfirm(null);
    if (t.type === 'build' && t.kind === 'mainBuilding') {
      if (!this.mainDraw) return this.hud.setConfirm(null);
      const r = this.world.canPlaceMainFree(this.mainDraw.rect);
      return this.hud.setConfirm('Build', r.ok ? n(r.cost!) : '', r.ok);
    }
    if ((t.type === 'build' || t.type === 'move') && this.ghostAt && this.ghost) {
      const g = this.ghost;
      if (t.type === 'move') return this.hud.setConfirm('Move here', '', g.check.ok);
      return this.hud.setConfirm('Build', n(this.world.freeCost(t.kind, g.x, g.y, g.a, undefined, t.design)), g.check.ok);
    }
    if (t.type === 'path' && this.pathPlan) return this.hud.setConfirm('Build', n(this.pathPlan.plan.cost), this.pathPlan.plan.add.length + this.pathPlan.plan.links.length > 0);
    if (t.type === 'land' && this.plotPick) {
      const p = this.world.plotAt(this.plotPick.x, this.plotPick.y)!;
      return this.hud.setConfirm('Buy', n(this.world.priceOf(p.id)), this.world.canBuyPlot(p.id).ok);
    }
    if (t.type === 'demolish' && this.marks.size) return this.hud.setConfirm('Bulldoze', this.marks.size > 1 ? `${this.marks.size} things` : '', true);
    this.hud.setConfirm(null);
  }

  /** Yes: do what is shown. The tool stays, ready for the next one. */
  private confirm(): void {
    const t = this.tool;
    if (t.type === 'build' && t.kind === 'mainBuilding') {
      if (this.mainDraw && this.world.canPlaceMainFree(this.mainDraw.rect).ok) this.placeMainDrawn();
    } else if (t.type === 'build' && this.ghostAt) this.tryBuild(this.ghostAt);
    else if (t.type === 'move' && this.ghostAt) this.tryMove(this.ghostAt);
    else if (t.type === 'path' && this.pathPlan) {
      const { line } = this.pathPlan;
      this.pathPlan = null;
      this.layPath(line);
      this.view.hideGhost();
      this.hud.setHint(this.toolHint());
    } else if (t.type === 'land' && this.plotPick) {
      this.tryBuyLand(this.plotPick);
      this.plotPick = null;
      this.view.hideGhost();
      this.hud.setHint(this.toolHint());
    } else if (t.type === 'demolish') this.clearMarks();
    this.refreshConfirm();
  }

  /** Draw again what is waiting for a yes, after two fingers moved the map. */
  private showWaiting(): void {
    const t = this.tool;
    if ((t.type === 'build' && t.kind !== 'mainBuilding') || t.type === 'move') {
      if (this.ghostAt) this.previewBuild(this.ghostAt);
    } else if (this.mainDraw) this.drawMain(this.ghostAt ?? this.mainDraw.from);
    else if (this.pathPlan) this.showPlan(this.pathPlan.plan);
    else if (this.marks.size) this.showMarks();
    else if (!this.plotPick) this.view.hideGhost();
    this.refreshConfirm();
  }

  /** Is the finger on the building being placed? Small ones get some room around them. */
  private overGhost(p: Pt): boolean {
    const g = this.ghost;
    const kind = this.tool.type === 'build' ? this.tool.kind : this.movingBuilding()?.kind;
    if (!g || !this.ghostAt || !kind) return false;
    const size = this.movingBuilding()?.plot ?? BUILDINGS[kind];
    const l = toLocal(g, p.x, p.y);
    const room = 26 * this.stage.unitsPerPixel();
    return Math.abs(l.x) < size.w / 2 + room && Math.abs(l.y) < size.h / 2 + room;
  }

  private pickPlot(t: Tile): void {
    const plot = this.world.plotAt(t.x, t.y);
    if (!plot || plot.owned) return;
    const check = this.world.canBuyPlot(plot.id);
    this.plotPick = t;
    const tiles: Tile[] = [];
    for (let y = plot.y; y < plot.y + plot.h; y++) for (let x = plot.x; x < plot.x + plot.w; x++) tiles.push({ x, y });
    this.view.highlight(tiles, check.ok ? 'ok' : 'bad');
    this.hud.setHint(check.ok ? `${this.world.priceOf(plot.id).toLocaleString('en-US')} coins for this land` : check.reason);
    this.refreshConfirm();
  }

  /** Pick something to bulldoze, or drop it again with a second tap. A drag only takes paths, jungle and rock. */
  private mark(p: Pt, clientX: number, clientY: number, dragging: boolean): void {
    const t = { x: Math.floor(p.x), y: Math.floor(p.y) };
    const b = this.buildingUnder(clientX, clientY);
    const n = b ? null : this.world.nearestNode(p.x, p.y, 0.7);
    if (b && dragging) return;
    if (b && BUILDINGS[b.kind].fixed) return this.hud.toast('This one stays where it is');
    if (!b && !n && !this.world.clearCost(t.x, t.y)) return;
    const m: Mark = b ? { ...t, building: b.id } : n ? { x: n.x, y: n.y, path: true } : t;
    const key = b ? `b${b.id}` : `${n ? 'p' : 't'}${m.x},${m.y}`;
    if (!this.marks.has(key)) this.marks.set(key, m);
    else if (!dragging) this.marks.delete(key);
    this.showMarks();
    this.refreshConfirm();
  }

  private showMarks(): void {
    const all = [...this.marks.values()];
    this.view.showMarks(all.filter((m) => m.building === undefined), all.flatMap((m) => (m.building !== undefined ? (this.world.building(m.building) ?? []) : [])));
    this.hud.setHint(all.length ? 'Tap one again to leave it' : this.toolHint());
  }

  private clearMarks(): void {
    this.history.begin();
    let done = 0;
    let why = '';
    // Buildings first: a path in use can only go once its building has.
    for (const m of [...this.marks.values()].sort((a, b) => Number(b.building !== undefined) - Number(a.building !== undefined))) {
      const r = m.building !== undefined ? this.world.removeBuilding(m.building) : m.path ? this.world.removePath(m.x, m.y) : this.world.clearNature(m.x, m.y);
      if (r.ok) {
        done++;
        this.history.touch();
      } else why = r.reason;
    }
    this.history.commit();
    this.marks.clear();
    this.view.hideGhost();
    this.hud.setHint(this.toolHint());
    this.sfx.play(done ? 'place' : 'error');
    if (why) this.hud.toast(why);
  }

  // ---------- activities (Pass 4 step 3) ----------

  private focusBuilding(id: number): void {
    const b = this.world.buildings.find((x) => x.id === id);
    if (!b) return;
    const at = this.world.rectOf(b);
    this.stage.glideTo(at.x, at.y);
    this.setTab('none');
    this.panel.showBuilding(id);
  }

  private togglePlan(hubId: number, slot: Slot): void {
    const r = this.sim.setPlanned(hubId, slot, !this.sim.isPlanned(hubId, slot));
    if (!r.ok) {
      this.sfx.play('error');
      this.hud.toast(r.reason);
    } else this.sfx.play('tap');
    this.refreshPlan();
    this.save();
  }

  // ---------- business: finances and people (Pass 5) ----------

  private refreshBusiness(): void {
    this.refreshPlan();
    this.refreshPeople();
    this.refreshFinances();
  }

  private refreshFinances(): void {
    const months = this.sim.books.slice(-6).map((b) => ({
      label: monthName(b.month, true),
      revenue: { rooms: b.rooms, venues: b.venues, activities: b.activities },
      expenses: { upkeep: b.upkeep, wages: b.wages, supplies: b.supplies, other: b.other },
    }));
    this.hud.setFinances({ months });
  }

  /** Who is on what, for the People view. */
  private refreshPeople(): void {
    const sim = this.sim;
    const role = this.peopleRole;
    const name = (id: number) => this.world.buildings.find((b) => b.id === id);
    const taskLabel = (task: string) => {
      if (task === GREET) return 'greeting';
      const b = name(Number(task.split(':')[1]));
      return b ? (activityOf(b.kind)?.name ?? BUILDINGS[b.kind].name).toLowerCase() : '';
    };
    const workers = sim.staff
      .filter((w) => w.role === role)
      .map((w) => ({
        id: w.id,
        name: w.name,
        skill: w.skill,
        wage: w.wage,
        role: w.role,
        busy:
          w.role === 'operations'
            ? SLOTS.filter((sl) => w.shifts?.[sl]).map((sl) => `${SLOT_NAMES[sl].toLowerCase()}: ${taskLabel(w.shifts![sl]!)}`).join(', ')
            : w.role === 'security' && w.post
              ? `at the ${BUILDINGS[name(Number(w.post.split(':')[1]))?.kind ?? 'pool'].name}`
              : '',
      }));
    const data: PeopleData = { role, workers, candidates: this.offerShown === role ? (sim.candidates[role] ?? null) : null };
    if (role === 'maintenance') {
      const need = this.world.buildings.filter((b) => BUILDINGS[b.kind].family !== 'decor').length;
      const cov = sim.maintenanceCoverage;
      data.coverage =
        cov >= 1
          ? `The team keeps up with all ${need} buildings.`
          : `The team keeps up with about ${Math.round(cov * 100)}% of your ${need} buildings: things wear faster and rooms aren’t as clean. Hire more.`;
    }
    if (role === 'operations') {
      const rows: NonNullable<PeopleData['shifts']> = [];
      const who = (task: string, sl: Slot) => sim.staff.find((w) => w.role === 'operations' && w.shifts?.[sl] === task)?.name ?? null;
      if (this.world.buildings.some((b) => b.kind === 'welcomeCenter'))
        rows.push({
          task: GREET,
          label: 'Greeting',
          cells: {
            morning: { open: true, who: who(GREET, 'morning') },
            afternoon: { open: false, who: null, note: 'mornings only' },
            evening: { open: false, who: null, note: '' },
          },
        });
      for (const b of this.world.buildings.filter((x) => activityOf(x.kind))) {
        const task = hubTask(b.id);
        const cells = Object.fromEntries(
          SLOTS.map((sl) => [sl, sim.isPlanned(b.id, sl) ? { open: true, who: who(task, sl) } : { open: false, who: null, note: 'not planned' }]),
        ) as Record<Slot, { open: boolean; who: string | null; note?: string }>;
        rows.push({ task, label: activityOf(b.kind)!.name, cells });
      }
      data.shifts = rows;
    }
    if (role === 'security')
      data.posts = this.world.buildings
        .filter((b) => b.kind === 'pool' || b.kind === 'lifeguardTower')
        .map((b) => ({ id: b.id, label: BUILDINGS[b.kind].name, who: sim.guardAt(b.id)?.name ?? null }));
    this.hud.setPeople(data);
  }

  /** Where a worker dropped on a building would go, or why they can't (Pass 6). */
  private staffTarget(workerId: number, x: number, y: number): { target: string; label: string } | { reason: string } {
    const w = this.sim.staff.find((s) => s.id === workerId);
    const b = this.buildingUnder(x, y);
    if (!w) return { reason: 'Drop on a building' };
    if (w.role === 'maintenance') return { reason: 'Maintenance staff look after every building' };
    if (!b) return { reason: 'Drop on a building' };
    const name = BUILDINGS[b.kind].name;
    if (w.role === 'security') {
      if (b.kind === 'pool' || b.kind === 'lifeguardTower') return { target: `post:${b.id}`, label: `Lifeguard at the ${name}` };
      return { reason: 'Lifeguards watch a pool or a lifeguard tower' };
    }
    if (b.kind === 'welcomeCenter') return { target: 'shift:morning:greet', label: 'Greeting team, mornings' };
    if (activityOf(b.kind)) {
      const planned = SLOTS.filter((sl) => this.sim.dayPlan.some((p) => p.hubId === b.id && p.slot === sl));
      const free = (planned.length ? planned : SLOTS).find((sl) => !w.shifts?.[sl]);
      if (!free) return { reason: `${w.name} already works every shift` };
      return { target: `shift:${free}:hub:${b.id}`, label: `Guide at the ${name}, ${SLOT_NAMES[free].toLowerCase()}` };
    }
    return { reason: 'Operations staff greet at the Welcome Center or guide activities' };
  }

  private staffOverMap(workerId: number | null, x: number, y: number): void {
    if (workerId === null) return this.hud.hideChip();
    const r = this.staffTarget(workerId, x, y);
    if ('reason' in r) this.hud.showChip(r.reason, 'info', x, y);
    else this.hud.showChip(r.label, 'ok', x, y);
  }

  private staffDropMap(workerId: number, x: number, y: number): void {
    this.hud.hideChip();
    const r = this.staffTarget(workerId, x, y);
    if ('reason' in r) {
      this.sfx.play('error');
      return this.hud.toast(r.reason);
    }
    this.assignStaff(workerId, r.target);
    this.hud.toast(r.label, 'good');
  }

  private assignStaff(workerId: number | null, target: string): void {
    const parts = target.split(':');
    let r: { ok: true } | { ok: false; reason: string } = { ok: true };
    if (parts[0] === 'shift') {
      const slot = parts[1] as Slot;
      const task = parts.slice(2).join(':');
      if (workerId === null) {
        const w = this.sim.staff.find((x) => x.shifts?.[slot] === task);
        if (w) r = this.sim.assignShift(w.id, slot, null);
      } else r = this.sim.assignShift(workerId, slot, task);
    } else if (parts[0] === 'post') {
      const id = Number(parts[1]);
      if (workerId === null) {
        const w = this.sim.guardAt(id);
        if (w) r = this.sim.assignPost(w.id, null);
      } else r = this.sim.assignPost(workerId, id);
    }
    if (!r.ok) {
      this.sfx.play('error');
      this.hud.toast(r.reason);
    } else this.sfx.play('tap');
    this.refreshPeople();
    this.refreshPlan();
    this.save();
  }

  /** The Plan sheet rows: every activity hub with its slots and today's turnout. */
  private refreshPlan(): void {
    this.planRefresh = performance.now();
    const rows = this.world.buildings
      .filter((b) => activityOf(b.kind))
      .map((b) => {
        const def = activityOf(b.kind)!;
        const blocked = def.route && !this.world.routeOf(b.id) ? 'Tap to draw its route' : null;
        const unguided = SLOTS.filter((sl) => this.sim.isPlanned(b.id, sl) && !this.sim.guideFor(b.id, sl)).map((sl) => SLOT_NAMES[sl].toLowerCase());
        const slots = Object.fromEntries(SLOTS.map((s) => [s, this.sim.isPlanned(b.id, s)])) as Record<Slot, boolean>;
        const went = Object.fromEntries(
          SLOTS.map((s) => {
            const t = this.sim.trips.find((x) => x.hubId === b.id && x.slot === s);
            return [s, t ? t.people : null];
          }),
        ) as Record<Slot, number | null>;
        return {
          hubId: b.id,
          name: BUILDINGS[b.kind].name,
          activity: def.name,
          icon: b.kind,
          quality: Math.round(this.sim.sessionQuality(b.id)),
          blocked: blocked ?? (unguided.length ? `No guide in the ${unguided.join(' and ')} (People)` : null),
          slots,
          went,
          price: activityPrice(def, this.sim.activityPrice(b.id)),
        };
      });
    this.hud.setPlan(rows);
  }

  private startRoute(hubId: number): void {
    this.setTool({ type: 'route', hubId, tiles: [] });
    this.hud.toast('Start beside the hub (white tiles), then drag through the landmarks', 'info');
  }

  /** Extend the route being drawn towards a tile; stepping back onto the last tile undoes. */
  private routeTo(t: Tile): void {
    if (this.tool.type !== 'route') return;
    const tool = this.tool;
    const hub = this.world.buildings.find((b) => b.id === tool.hubId);
    const def = hub && activityOf(hub.kind);
    if (!def) return;
    const tiles = tool.tiles;
    if (!tiles.length) {
      if (routeStarts(this.world, tool.hubId).some((s) => s.x === t.x && s.y === t.y)) tiles.push(t);
      return this.drawDraft();
    }
    for (const step of manhattanSteps(tiles[tiles.length - 1], t)) {
      const prev = tiles[tiles.length - 1];
      if (tiles.length >= 2 && tiles[tiles.length - 2].x === step.x && tiles[tiles.length - 2].y === step.y) {
        tiles.pop();
        continue;
      }
      if (tiles.length >= MAX_ROUTE * routeScale(this.world) || !canStepOn(this.world, def, step, prev).ok) break;
      tiles.push(step);
    }
    this.drawDraft();
  }

  private drawDraft(): void {
    if (this.tool.type !== 'route') return;
    const { hubId, tiles } = this.tool;
    const hub = this.world.buildings.find((b) => b.id === hubId);
    const def = hub && activityOf(hub.kind);
    if (!hub || !def?.route) return;
    const check = tiles.length ? this.world.checkRoute(hubId, tiles) : { ok: true as const };
    this.activityView.setDraft(tiles, routeStarts(this.world, hubId), check.ok, def.route);
    if (!tiles.length) return this.hud.setHint(HINTS.route);
    const route = { hubId, kind: def.route, tiles };
    const seen = landmarksOn(route, this.world.landmarks);
    const q = routeQuality(this.world, route, def, this.world.landmarks);
    this.hud.setHint(`${tiles.length} tiles · ${seen.length ? seen.map((l) => l.name).join(', ') : 'no landmarks yet'} · quality ${q}`);
  }

  /** ✓ saves the route (if it's valid); Esc throws the draft away. */
  private finishRoute(commit: boolean): void {
    if (this.tool.type !== 'route') return;
    const { hubId, tiles } = this.tool;
    if (commit && tiles.length) {
      const r = this.history.run(() => this.world.setRoute(hubId, tiles));
      if (!r.ok) {
        this.sfx.play('error');
        return this.hud.toast(r.reason);
      }
      this.sfx.play('chime');
      this.hud.toast('Route saved: add it to the plan', 'good');
    }
    this.setTool({ type: 'none' });
    this.focusBuilding(hubId);
  }

  /** Turn what you're placing, by 15° (keys) or 45° (the button). */
  private rotate(step = Math.PI / 4): void {
    if (this.tool.type !== 'build' && this.tool.type !== 'move') return;
    this.tool.turn = wrapAngle(this.tool.turn + step);
    if (this.mainDraw) return this.drawMain(this.ghostAt ?? this.mainDraw.from);
    if (this.ghostAt) this.previewBuild(this.ghostAt);
  }

  /** Tag (or untag) beach tiles under a drag; the first tile picks which. */
  private paintBeach(t: Tile): void {
    if (this.tool.type !== 'beach') return;
    if (this.tool.on === null) this.tool.on = !this.world.isBeach(t.x, t.y);
    if (this.world.isBeach(t.x, t.y) === this.tool.on) return;
    const r = this.world.setBeach(t.x, t.y, this.tool.on);
    if (r.ok) this.history.touch();
    this.view.highlight([t], r.ok ? 'ok' : 'bad');
  }

  private tryMove(p: Pt): void {
    if (this.tool.type !== 'move') return;
    const { id } = this.tool;
    this.previewBuild(p);
    const g = this.ghost;
    if (!g) return;
    const r = this.history.run(() => this.world.moveFree(id, g.x, g.y, g.a));
    if (!r.ok) {
      this.sfx.play('error');
      return this.hud.toast(r.reason);
    }
    this.sfx.play('place');
    this.setTool({ type: 'none' });
    this.hud.toast('Moved', 'good');
  }

  private undo(): void {
    // While drawing a route, undo takes back the last few tiles.
    if (this.tool.type === 'route') {
      this.tool.tiles.splice(Math.max(0, this.tool.tiles.length - 4));
      return this.drawDraft();
    }
    if (this.history.undo()) this.hud.toast('Undone', 'info');
    if (this.touch) this.showWaiting();
    else if (this.tool.type === 'build' && this.ghostAt) this.previewBuild(this.ghostAt);
  }

  private newIsland(): void {
    this.newGame.show(true, !Coach.seen);
  }

  /** Start a scenario or the sandbox on a fresh island. */
  private startNewGame(choice: NewGameChoice): void {
    this.coach.finish();
    const scenario = 'scenario' in choice ? SCENARIOS.find((x) => x.id === choice.scenario) : undefined;
    const island = scenario ? scenario.island : SANDBOX_ISLAND;
    this.keepDesigns();
    const fresh = World.onIsland(islandLayout(island), scenario ? scenario.startMoney : 50000);
    if (scenario?.prebuilt) applyPrebuilt(fresh, scenario.prebuilt);
    fresh.placeWelcomeCenter();
    // Your designs come along (Pass 20); they go in first, so an old resort's rooms find theirs.
    fresh.carryDesigns(this.profile.designs);
    this.world.restore(fresh.snapshot());
    this.view.frameStart();
    this.sim.reset();
    this.sim.startLife(Math.floor(Math.random() * 0x7fffffff));
    this.eventCard.hide();
    this.weatherView.setSky(this.sim.sky, true);
    this.sim.progression = !!scenario;
    this.sim.brought = tidyPicks(choice.bring ?? [], this.sim.hasUpgrade);
    this.profile.brought = [...this.sim.brought];
    this.saveProfile();
    this.sim.startScenario(scenario ? scenario.id : null);
    this.world.ensureDesigns();
    this.attachCampaign();
    this.refreshResearch(true);
    this.refreshRatings();
    this.report.hide();
    this.season.hide();
    this.certificate.hidden = true;
    this.history.clear();
    this.setTool({ type: 'none' });
    this.onWorldChange();
    this.setSpeed(1);
    const guided = 'scenario' in choice && choice.tutorial;
    if (guided) this.sim.firstSeason();
    this.save();
    if (guided) return this.coach.start();
    this.setSpeed(0);
    this.season.show();
    this.hud.toast(scenario ? `${scenario.name}: ${scenario.twist ? `${TWISTS[scenario.twist].icon} ${TWISTS[scenario.twist].text.toLowerCase()}` : scenario.prebuilt ? 'the old resort needs work' : 'build rooms and paths before the first ferry'}` : 'Sandbox: everything is unlocked', 'info');
  }

  /** Listen to the current scenario for medals, objectives and the end. */
  private attachCampaign(): void {
    const c = this.sim.campaign;
    this.goals.setCampaign(c);
    if (!c) return;
    c.on((e) => {
      switch (e.type) {
        case 'objectiveDone': {
          const r = e.objective.reward;
          this.sfx.play('chime');
          if (r.coins) this.hud.bump('coins');
          return this.hud.toast(`Goal done: ${e.objective.label} · ${r.coins ? `+${r.coins} coins` : `+${r.research} research`}`, 'good');
        }
        case 'medal':
        {
          this.sfx.play('fanfare');
          const r = this.profile.awardMedal(c.def.id, e.tier);
          this.saveProfile();
          // A milestone: pause and show what was won. Two medals on one night share a card.
          if (!this.milestone) this.milestone = { won: [], speed: this.speed };
          this.milestone.won.push({ tier: e.tier, ...r });
          this.setSpeed(0);
          const motion = !this.settings.reduceMotion;
          if (motion) this.hud.celebrate(`${MEDAL_NAMES[e.tier]} medal!`, `+${r.xp} XP`, true);
          this.certificate.innerHTML = milestoneHtml(c, this.milestone.won, motion);
          this.certificate.hidden = false;
          this.save();
          return;
        }
        case 'finished': {
          const xp = this.profile.finishMission(c.def.id, this.sim.rating);
          this.saveProfile();
          // Gold ends the mission: the milestone card stays and notes the final-rating bonus.
          if (this.milestone && !this.certificate.hidden) {
            const line = this.certificate.querySelector('[data-finalxp]');
            if (line && xp) line.textContent = ` · +${xp} for the final rating`;
            // The mission is over: no next medal to play for.
            this.certificate.querySelector('.next-medal')?.remove();
            const keep = this.certificate.querySelector('[data-keep]');
            if (keep) keep.textContent = 'Keep playing this resort';
            this.save();
            return;
          }
          this.certificate.innerHTML = certificateHtml(c, xp, this.profile.xp);
          this.certificate.hidden = false;
          this.save();
          return;
        }
      }
    });
  }

  /** Research on the home screen, paid in experience; it applies to every resort. */
  private buyResearch(id: string): void {
    const r = this.profile.buy(id);
    if (!r.ok) {
      this.sfx.play('error');
      return this.hud.toast(r.reason.replace(' points', ' XP'));
    }
    this.sfx.play('chime');
    this.saveProfile();
    this.refreshResearch(true);
  }

  private saveProfile(): void {
    store.set(KEYS.profile, JSON.stringify(this.profile.data()));
    this.newGame.refresh();
  }

  private onMoneyChange(): void {
    this.hud.setCoins(this.world.money);
    this.hud.setAffordable('path', this.world.money >= PATH_COST);
    const land = this.world.nextPlotPrice ?? this.world.plotPrice;
    this.hud.setLandPrice(land);
    this.hud.setAffordable('land', this.world.money >= land);
    for (const k of BUILDING_KINDS) this.hud.setAffordable(k, this.world.money >= BUILDINGS[k].cost);
    this.refreshDesigns();
    // One Main Building per resort.
    this.hud.setCardHidden('mainBuilding', !!this.mainBuilding);
    this.hud.setAffordable('mainBuilding', this.world.money >= MAIN_MIN * MAIN_MIN * SHELL_TILE);
    // A ghost that just became affordable should turn green.
    if (this.tool.type === 'build' && this.ghostAt) this.previewBuild(this.ghostAt);
  }

  private onWorldChange(): void {
    this.onMoneyChange();
    // History commits after the edit that triggered this event, so read it next tick.
    queueMicrotask(() => this.hud.setUndo(this.history.canUndo));
    if (this.selectedGuest !== null) this.showRoomMarks();
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.save(), 300);
    this.coach.update();
  }

  /** Your room designs are yours, not the resort's: the profile keeps them for the next one. */
  private keepDesigns(): void {
    if (!this.world.designs.length || JSON.stringify(this.world.designs) === JSON.stringify(this.profile.designs)) return;
    this.profile.designs = structuredClone(this.world.designs);
    this.saveProfile();
  }

  /** Autosave; `backup` first keeps the previous save as the day's restore point. */
  private save(backup = false): void {
    this.sinceSave = 0;
    this.keepDesigns();
    writeSave({ world: this.world.snapshot(), sim: this.sim.snapshot() }, backup);
    // Research points trickle in while you play.
    if (this.profile.xp !== this.savedXp) {
      this.savedXp = this.profile.xp;
      this.saveProfile();
    }
  }

  // ---------- previews ----------

  /** The point on the island under a screen point, hills included. */
  private pointAt(clientX: number, clientY: number): Pt | null {
    const p = this.stage.terrainAt(clientX, clientY);
    return p ? { x: p.x, y: p.z } : null;
  }

  /** The building drawn under a screen point (roofs count, not just the ground). */
  private buildingUnder(clientX: number, clientY: number): Building | undefined {
    const ray = this.stage.rayAt(clientX, clientY);
    let best: Building | undefined;
    let near = Infinity;
    for (const b of this.world.buildings) {
      if (b.parentId !== undefined) continue;
      const base = this.view.floorOf(b);
      const decor = BUILDINGS[b.kind].family === 'decor';
      const tall = decor ? 0.9 : 0.85 + 0.58 * ((b.floors ?? 1) - 1) + (b.kind === 'mainBuilding' ? 0.5 : 0);
      this.world.rectsOf(b).forEach((r, i) => {
        const d = boxHit(ray, decor ? { ...r, w: 0.6, h: 0.6 } : r, base, base + (i ? 0.4 : tall));
        if (d !== null && d < near) {
          near = d;
          best = b;
        }
      });
    }
    return best;
  }

  private movingBuilding(): Building | undefined {
    return this.tool.type === 'move' ? this.world.building(this.tool.id) : undefined;
  }

  private previewBuild(p: Pt): void {
    const tool = this.tool;
    if (tool.type !== 'build' && tool.type !== 'move') return;
    const moving = this.movingBuilding();
    const kind = tool.type === 'build' ? tool.kind : moving?.kind;
    if (!kind || kind === 'mainBuilding') return;
    const design = tool.type === 'build' ? tool.design : undefined;
    // Undone while it was picked.
    if (design !== undefined && !this.world.design(design)) return this.setTool({ type: 'none' });
    this.ghostAt = p;
    this.ghost = suggest(this.world, kind, p.x, p.y, { turn: tool.turn, snap: this.snap, moving, design });
    this.view.showGhost(kind, this.ghost, this.ghost.check.ok, moving);
    this.explainGhost(kind, moving, design);
    this.refreshConfirm();
  }

  /** One short line under the ghost: the price and how good the spot is, or why it can't go there. */
  private explainGhost(kind: BuildingKind, moving?: Building, design?: number): void {
    const g = this.ghost!;
    if (!g.check.ok) return this.hud.setHint(g.check.reason);
    const cost = this.world.freeCost(kind, g.x, g.y, g.a, moving, design);
    const reached = moving || this.world.hasPath({ id: -1, kind, x: Math.floor(g.x), y: Math.floor(g.y), rot: 0, builtDay: 0, free: { x: g.x, y: g.y, a: g.a } });
    const price = `${cost.toLocaleString('en-US')} coins${reached ? '' : ' · ⚠ no path yet'}`;
    const def = BUILDINGS[kind];
    if (def.decor || kind === 'mainBuilding') return this.hud.setHint(this.touch ? price : `${price} · R turns it`);
    // What this spot is worth, so moving the ghost around is a small game of its own.
    const s = spotOf(this.world, this.sim.appeal, kind, { x: g.x, y: g.y, w: def.w, h: def.h, a: g.a }, moving);
    const why = s.notes.map((n) => `${n.ok ? '+' : '−'} ${n.text}`).join(' · ');
    this.hud.setHint(`${starText(s)} ${price}${why ? ` · ${why}` : ''}`);
  }

  /** The path a tap (or the pointer resting) at a point would lay: straight from the nearest one. */
  private extendTo(p: Pt): PathPlan {
    const n = this.world.nearestNode(p.x, p.y, 14);
    return this.world.planPath(n ? this.world.bendAround([this.world.nodePos(n), p]) : [p]);
  }

  /** The stroke so far, joined to the nearest path if it began a little way off. */
  private strokeLine(): Pt[] {
    const line = tidyStroke(this.stroke ?? []);
    if (!line.length) return line;
    const n = this.world.nearestNode(line[0].x, line[0].y, 5);
    return this.world.bendAround(n ? [this.world.nodePos(n), ...line] : line);
  }

  private showPlan(plan: PathPlan): void {
    this.view.showPath(plan, !plan.stopped);
    this.hud.setHint(plan.stopped && !plan.add.length ? plan.stopped : `${plan.cost.toLocaleString('en-US')} coins${plan.stopped ? ` · ${plan.stopped}` : ''}`);
  }

  private previewHover(p: Pt | null, clientX = 0, clientY = 0): void {
    if (!p) return this.view.hideGhost();
    const t = { x: Math.floor(p.x), y: Math.floor(p.y) };
    switch (this.tool.type) {
      case 'build':
        this.ghostAt = p;
        if (this.tool.kind === 'mainBuilding') {
          if (!this.mainDraw) this.view.showDot(p.x, p.y, this.world.isLand(t.x, t.y) && !this.world.buildingAtPoint(p.x, p.y));
          return;
        }
        return this.previewBuild(p);
      case 'move':
        return this.previewBuild(p);
      case 'path':
        return this.showPlan(this.extendTo(p));
      case 'demolish': {
        const b = this.buildingUnder(clientX, clientY);
        if (b) return this.view.highlightBuilding(b, BUILDINGS[b.kind].fixed ? 'info' : 'bad');
        const n = this.world.nearestNode(p.x, p.y, 0.7);
        if (n) {
          const at = this.world.nodePos(n);
          return this.view.showDot(at.x, at.y, false);
        }
        if (this.world.clearCost(t.x, t.y)) return this.view.highlight([t], this.world.canClear(t.x, t.y).ok ? 'warn' : 'info');
        return this.view.hideGhost();
      }
      default:
        return this.view.hideGhost();
    }
  }

  // ---------- actions ----------

  private tryBuild(p: Pt): void {
    if (this.tool.type !== 'build') return;
    const { kind, design } = this.tool;
    this.previewBuild(p);
    const g = this.ghost;
    if (!g) return;
    const cost = this.world.freeCost(kind, g.x, g.y, g.a, undefined, design);
    const r = this.history.run(() => this.world.placeFree(kind, g.x, g.y, g.a, design));
    if (!r.ok) {
      this.sfx.play('error');
      this.hud.toast(r.reason);
    } else {
      this.sfx.play('place');
      if (r.building) this.popCoins(r.building, -cost);
      if (r.building && !this.world.hasPath(r.building)) this.hud.toast(BUILDINGS[kind].passive ? 'Built. Guests need a path to the beach to use it' : 'Built. Guests can use it once a path reaches it', 'info');
    }
    if (r.ok && this.touch) {
      // The next one waits for a new spot.
      this.ghostAt = this.ghost = null;
      this.view.hideGhost();
      this.hud.setHint('Built. Tap where the next one goes, or Cancel to stop');
      return this.refreshConfirm();
    }
    this.previewBuild(p);
  }

  /** Bulldoze what's under the pointer. While dragging, only paths and nature go. */
  private bulldoze(p: Pt, clientX: number, clientY: number, dragging: boolean): void {
    const s = this.sweep;
    if (!s) return;
    const t = { x: Math.floor(p.x), y: Math.floor(p.y) };
    const b = this.buildingUnder(clientX, clientY);
    const n = b ? null : this.world.nearestNode(p.x, p.y, 0.7);
    const key = b ? `b${b.id}` : n ? `p${n.x},${n.y}` : `t${t.x},${t.y}`;
    if (key === s.last || (dragging && b)) return;
    s.last = key;
    const r = b
      ? BUILDINGS[b.kind].fixed
        ? { ok: false as const, reason: 'This one stays where it is' }
        : this.world.removeBuilding(b.id)
      : n
        ? this.world.removePath(n.x, n.y)
        : this.world.clearNature(t.x, t.y);
    if (r.ok) {
      s.done++;
      this.history.touch();
      this.sfx.play('tap');
    } else if (!dragging) {
      this.sfx.play('error');
      this.hud.toast(r.reason);
    }
  }

  private endStroke(tap: boolean): void {
    const line = this.stroke && !tap ? this.strokeLine() : null;
    const at = this.stroke?.[this.stroke.length - 1];
    this.stroke = null;
    if (!at) return;
    const n = this.world.nearestNode(at.x, at.y, 14);
    const way = line ?? (n ? this.world.bendAround([this.world.nodePos(n), at]) : [at]);
    if (!this.touch) return this.layPath(way);
    this.pathPlan = { line: way, plan: this.world.planPath(way) };
    this.showPlan(this.pathPlan.plan);
    this.refreshConfirm();
  }

  private layPath(line: Pt[]): void {
    const r = this.history.run(() => this.world.drawPath(line));
    if (!r.ok) {
      this.sfx.play('error');
      return this.hud.toast(r.reason);
    }
    this.sfx.play('place');
    const end = r.plan!.line[r.plan!.line.length - 1];
    if (r.plan!.cost) this.coinPops.spawn(end.x, end.y, -r.plan!.cost, this.stage.groundHeight?.(end.x, end.y) ?? 0);
    if (r.plan!.stopped) this.hud.toast(r.plan!.stopped, 'info');
  }

  /** A tap with no tool: pick a guest or building, or place the selected arrival. */
  private inspect(clientX: number, clientY: number): void {
    const g = this.guestView.pickScreen(clientX, clientY, this.stage.camera, this.stage.canvas);
    if (g && this.sim.queue.includes(g)) {
      this.setTab('guests');
      return this.selectGuest(g.id);
    }
    const flag = this.flags.at(clientX, clientY);
    const b = this.buildingUnder(clientX, clientY) ?? (flag !== null ? this.world.building(flag) : undefined);
    if (this.selectedGuest !== null) {
      const room = this.asRoom(b);
      if (room) return this.tryCheckIn(this.selectedGuest, room.id);
      if (!g) return this.selectGuest(null);
    }
    if (g) return this.panel.showGuest(g.id);
    if (b?.kind === 'mainBuilding') return this.openInterior();
    if (b) return this.panel.showBuilding(b.id);
    this.panel.close();
  }

  // ---------- input ----------

  private onTrayDown(item: TrayItem, e: PointerEvent): void {
    // Tapping the card you already have picked puts it down; dragging it still builds.
    const again = this.tool.type === 'build' && (this.tool.design !== undefined ? `design:${this.tool.design}` : this.tool.kind) === item;
    // A finger may be about to swipe the cards or hold one for details: pick it when it lifts.
    if (this.touch) return void (this.trayDrag = { item, sx: e.clientX, sy: e.clientY, moved: false, again, wait: e.timeStamp });
    if (this.selectTrayItem(item)) this.trayDrag = { item, sx: e.clientX, sy: e.clientY, moved: false, again };
  }

  /** Pick a build card's tool (tap, keyboard, or the start of a drag). */
  private selectTrayItem(item: TrayItem): boolean {
    const locked = this.hud.lockReason(item);
    if (locked) {
      this.sfx.play('error');
      this.hud.toast(/^Research/.test(locked) ? `${locked}: open Business, then Research` : locked);
      return false;
    }
    this.sfx.play('tap');
    if (item === 'designer') this.openDesigner();
    else if (item === 'path') this.setTool(this.tool.type === 'path' ? { type: 'none' } : { type: 'path' });
    else if (item === 'land') this.setTool(this.tool.type === 'land' ? { type: 'none' } : { type: 'land' });
    else if (item === 'bulldoze') this.setTool(this.tool.type === 'demolish' ? { type: 'none' } : { type: 'demolish' });
    else if (item === 'beach') this.setTool(this.tool.type === 'beach' ? { type: 'none' } : { type: 'beach', on: null });
    else {
      const id = designId(item);
      const d = this.world.design(id ?? undefined);
      if (id !== null && !d) return false;
      const kind = d ? lodgeOf(d) : (item as BuildingKind);
      const same = this.tool.type === 'build' && this.tool.kind === kind && this.tool.design === d?.id;
      this.setTool({ type: 'build', kind, turn: same && this.tool.type === 'build' ? this.tool.turn : 0, ...(d ? { design: d.id } : {}) });
    }
    return true;
  }

  private bindInput(canvas: HTMLCanvasElement): void {
    this.touch = window.matchMedia('(pointer: coarse)').matches;
    this.hud.setTouch(this.touch);
    window.addEventListener(
      'pointerdown',
      (e) => {
        this.fling = null;
        const touch = e.pointerType !== 'mouse';
        if (touch === this.touch) return;
        this.touch = touch;
        this.hud.setTouch(touch);
        // Switched halfway: nothing is left waiting for a button that isn't there.
        if (this.tool.type !== 'none' && this.tool.type !== 'route') this.setTool({ type: 'none' });
      },
      { capture: true, passive: true },
    );
    for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel']) window.addEventListener(ev, () => (this.lastInput = performance.now()), { passive: true });
    // Drags that start on a tray card.
    window.addEventListener('pointermove', (e) => this.dragCardTo(e, canvas));
    window.addEventListener('pointerup', (e) => this.dropCard(e, canvas));
    window.addEventListener('pointercancel', () => {
      const d = this.cardDrag;
      this.cardDrag = null;
      this.hud.setDraggingGuest(false);
      this.hud.hideChip();
      if (d?.moved && this.selectedGuest === d.id) this.showRoomMarks();
    });
    window.addEventListener('pointermove', (e) => {
      const d = this.trayDrag;
      if (!d) return;
      if (d.wait !== undefined) {
        // Pulled up out of the row: carry it onto the map.
        if (d.sy - e.clientY < 24) return;
        d.wait = undefined;
        if (!this.selectTrayItem(d.item)) return void (this.trayDrag = null);
      }
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > TAP_SLOP) d.moved = true;
      if (d.moved && document.elementFromPoint(e.clientX, e.clientY) === canvas && this.tool.type === 'build') {
        const p = this.pointAt(e.clientX, e.clientY);
        if (p) this.previewBuild(p);
      }
    });
    window.addEventListener('pointerup', (e) => {
      const d = this.trayDrag;
      this.trayDrag = null;
      if (d?.wait !== undefined) {
        // By the finger's own clock, so a busy moment never turns a tap into a long press.
        if (e.timeStamp - d.wait < 430 && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) <= TOUCH_SLOP) {
          this.hud.hideInfo();
          this.selectTrayItem(d.item);
        }
        return;
      }
      if (this.touch) return;
      if (d && !d.moved && d.again) return this.setTool({ type: 'none' });
      if (!d || !d.moved || this.tool.type !== 'build') return;
      if (document.elementFromPoint(e.clientX, e.clientY) !== canvas) return this.view.hideGhost();
      const p = this.pointAt(e.clientX, e.clientY);
      if (p) this.tryBuild(p);
    });
    window.addEventListener('pointercancel', () => (this.trayDrag = null));

    ownStrokes(canvas);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => this.onDown(e, canvas));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onUp(e, true));
    canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !this.ptrs.size && this.tool.type !== 'none') this.view.hideGhost();
      if (this.selectedGuest !== null && !this.cardDrag) this.hud.hideChip();
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (e.shiftKey && (this.tool.type === 'build' || this.tool.type === 'move')) return this.rotate(Math.sign(e.deltaY || e.deltaX) * (Math.PI / 24));
        this.stage.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY, !this.settings.reduceMotion);
      },
      { passive: false },
    );

    // WASD / arrow keys pan the view (laptops), held for as long as you like.
    const alt = (e: KeyboardEvent, on: boolean) => {
      if (e.key !== 'Alt' || this.snap === on) return;
      e.preventDefault();
      this.snap = on;
      if (this.ghostAt) this.previewBuild(this.ghostAt);
    };
    window.addEventListener('keydown', (e) => alt(e, false));
    window.addEventListener('keyup', (e) => alt(e, true));
    window.addEventListener('keyup', (e) => this.panKeys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => {
      this.panKeys.clear();
      this.snap = true;
    });
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      const key = e.key.toLowerCase();
      if (PAN_KEYS[key] && !e.ctrlKey && !e.metaKey && !this.newGame.open) {
        e.preventDefault();
        this.panKeys.add(key);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        return this.undo();
      }
      if (e.key === 'Escape' && !this.eventCard.open) return this.back();
      if (this.newGame.open || !this.certificate.hidden) return;
      if (this.eventCard.open) {
        if (/^[1-9]$/.test(e.key)) this.eventCard.pick(Number(e.key) - 1);
        return;
      }
      if (this.season.open) return e.key === 'Enter' ? this.season.confirm() : undefined;
      if (e.key === 'Enter' && this.report.open) return this.report.confirm();
      if (e.key === ' ') {
        e.preventDefault();
        return this.setSpeed(this.speed === 0 ? 1 : 0);
      }
      switch (e.key.toLowerCase()) {
        case 'g':
          return this.setTab(this.tab === 'guests' ? 'none' : 'guests');
        case 'l':
          return this.setTool({ type: 'land' });
        case 'r':
          return this.rotate(e.shiftKey ? -Math.PI / 12 : Math.PI / 12);
        case 'q':
          return this.stage.turn(-1, !this.settings.reduceMotion);
        case 'e':
          return this.stage.turn(1, !this.settings.reduceMotion);
        case 'x':
          return this.setTool({ type: 'demolish' });
        case '1':
          return this.setTool({ type: 'path' });
        case '2':
        case '3':
        case '4':
        case '5':
        case '6':
        case '7':
        case '8':
        case '9': {
          const kind = BUILDING_KINDS[Number(e.key) - 2];
          // Room keys pick your designs, in the order of their cards.
          const lodge = LODGES.indexOf(kind);
          const design = lodge >= 0 ? this.world.designs[lodge] : undefined;
          if (lodge >= 0 && !design) return;
          return void this.selectTrayItem(design ? `design:${design.id}` : kind);
        }
      }
    });
  }

  /**
   * Esc: close the topmost layer only, in stacking order — dialogs, popovers, side panels,
   * the selected guest, the active tool, then the sheet. The night report stays until Start day.
   */
  // ---------- the Main Building (Pass 8) ----------

  private get mainBuilding() {
    return this.world.buildings.find((b) => b.kind === 'mainBuilding');
  }

  /** A building you can put guests in: a room building, or the Main Building's best free room for them. */
  private asRoom(b: ReturnType<World['buildingAt']>) {
    if (!b) return null;
    if (b.kind !== 'mainBuilding') return this.sim.isRoom(b) ? b : null;
    const wings = this.world.wingsOf(b.id).filter((x) => HOTEL_KINDS.includes(x.kind));
    const free = wings.filter((x) => this.sim.hasVacancy(x));
    const id = this.cardDrag?.id ?? this.selectedGuest;
    const g = id !== null ? this.sim.guest(id) : undefined;
    if (g && free.length > 1) return free.map((x) => ({ x, m: this.sim.match(g, x).score })).sort((p, q) => q.m - p.m)[0].x;
    return free[0] ?? wings[0] ?? null;
  }

  private openInterior(): void {
    const m = this.mainBuilding;
    if (!m || !m.size || !m.interior) return;
    const wings = this.world.wingsOf(m.id);
    const view = {
      id: m.id,
      w: m.size.w,
      h: m.size.h,
      interior: m.interior,
      money: this.world.money,
      roomsInUse: wings.filter((x) => HOTEL_KINDS.includes(x.kind)).reduce((n, x) => n + this.sim.occupancy(x.id), 0),
      has: (topic: string) => this.sim.hasTopic(topic),
      designs: this.world.designs,
      updates: this.sim.roomUpdates(m.id),
      rate: (cls: number, design?: number) => ({
        step: this.world.design(design)?.price ?? this.sim.roomRates[cls] ?? (2 as PriceStep),
        prices: PRICE_STEPS.map((_, i) => roomRateOf(cls, i as PriceStep)),
      }),
      // Bedrooms of one class are run together, so they share one answer.
      fit: (cls: number, design?: number) => {
        const x = this.world.wingsOf(m.id).find((k) => k.kind === HOTEL_KINDS[cls - 1] && k.design?.id === design);
        return x ? fitHtml(this.sim, x) : '';
      },
      wings: wings.flatMap((x) => {
        if (!x.room || !this.sim.venueDef(x)) return [];
        const v = this.sim.venue(x.id);
        const paid = priceOf(x.kind, 2) > 0;
        return [{ id: x.id, floor: x.room.f, cell: x.room.c, price: v.price, prices: paid ? [0, 1, 2, 3, 4].map((i) => priceOf(x.kind, i as PriceStep)) : [], line: paid ? `${v.visitsToday} sold this month · ${v.revenueToday} coins` : `${v.visitsToday} visits this month` }];
      }),
    };
    if (this.interior.open) this.interior.update(view);
    else this.interior.show(view);
  }

  private afterInterior(r: { ok: true; cost: number } | { ok: false; reason: string }) {
    if (!r.ok) {
      this.sfx.play('error');
      return r;
    }
    this.sfx.play(r.cost > 0 ? 'place' : 'tap');
    if (r.cost > 0) this.hud.bump('coins');
    this.save();
    queueMicrotask(() => this.interior.open && this.openInterior());
    return r;
  }

  // ---------- room designs (Pass 13) ----------

  private designerView(): DesignerView {
    return {
      designs: this.world.designs,
      money: this.world.money,
      can: (kind) => this.sim.canFurnish(kind),
      uses: (id) => {
        const u = this.sim.designUpdates(id);
        return { rooms: this.world.designUses(id), older: u.rooms, cost: u.cost, stuck: u.stuck };
      },
      lock: (cls) => {
        const g = this.sim.buildGate(LODGES[cls - 1]);
        return g.ok ? null : g.reason;
      },
    };
  }

  private openDesigner(id?: number): void {
    this.putDown();
    this.panel.close();
    if (this.tab !== 'none') this.setTab('none');
    this.designer.show(this.designerView(), id);
  }

  /** The design cards in the build tray. */
  private refreshDesigns(): void {
    const w = this.world;
    this.hud.setDesigns(
      w.designs.map((d) => {
        const kind = lodgeOf(d);
        const gate = w.designGate(d);
        const cost = designCost(d);
        return {
          id: d.id,
          name: d.name,
          kind,
          cls: designClass(d),
          size: `${d.w} × ${d.h} tiles · comfort ${designComfort(d)}`,
          cost,
          rate: roomRateOf(designClass(d), d.price),
          affordable: w.money >= cost,
          lock: gate.ok ? null : gate.reason,
          outdated: w.buildings.reduce((n, b) => n + (b.design?.id === d.id && b.parentId === undefined ? w.outdated(b) : 0), 0),
        };
      }),
    );
  }

  private priceDesign(design: number, step: PriceStep): void {
    this.history.run(() => {
      this.world.setDesignPrice(design, step);
      return { ok: true };
    });
    this.refreshDesigns();
    this.save();
  }

  private payFor(id: number, cost: number): void {
    const b = this.world.building(id);
    if (b && cost) this.popCoins(b, -cost);
  }

  private updateDesign(design: number): { ok: true; message: string } | { ok: false; reason: string } {
    const r = this.history.run(() => this.sim.updateDesign(design));
    this.sfx.play(r.ok ? 'place' : 'error');
    if (!r.ok) return r;
    this.save();
    const paid = r.cost ? ` · ${Math.abs(r.cost).toLocaleString('en-US')} coins${r.cost < 0 ? ' back' : ''}` : '';
    return { ok: true, message: `${r.rooms} room${r.rooms === 1 ? '' : 's'} updated${paid}${r.stuck ? ` · ${r.stuck} without space for the new size` : ''}` };
  }

  /** Drawing the walls: whole tiles in size, from the corner you started at. */
  private drawMain(p: Pt): void {
    const d = this.mainDraw;
    if (!d || this.tool.type !== 'build') return;
    this.ghostAt = p;
    const a = this.tool.turn;
    const l = toLocal({ ...d.from, a }, p.x, p.y);
    const w = Math.max(1, Math.round(Math.abs(l.x)));
    const h = Math.max(1, Math.round(Math.abs(l.y)));
    const c = toMap({ ...d.from, a }, (Math.sign(l.x || 1) * w) / 2, (Math.sign(l.y || 1) * h) / 2);
    d.rect = { x: c.x, y: c.y, w, h, a };
    const r = this.world.canPlaceMainFree(d.rect);
    this.view.showPlan(d.rect, r.ok);
    this.hud.setHint(r.ok ? `${w} × ${h} tiles · ${r.cost!.toLocaleString('en-US')} coins for the walls` : `${w} × ${h}: ${r.reason}`);
    this.refreshConfirm();
  }

  private placeMainDrawn(): void {
    const d = this.mainDraw;
    this.mainDraw = null;
    this.view.hideGhost();
    if (!d) return;
    const r = this.history.run(() => this.world.placeMainFree(d.rect));
    if (!r.ok) {
      this.sfx.play('error');
      return this.hud.toast(r.reason);
    }
    this.sfx.play('place');
    this.setTool({ type: 'none' });
    this.hud.toast('Walls up! Lay out the floors inside', 'good');
    this.save();
    this.openInterior();
  }

  /** Right click or the ✕ button: stop the current tool (a route in progress is dropped). */
  private cancelTool(): void {
    if (this.tool.type === 'route') return this.finishRoute(false);
    if (this.tool.type !== 'none') {
      this.setTool({ type: 'none' });
      this.view.hideGhost();
    }
  }

  private back(): void {
    if (this.newGame.open) return void this.newGame.cancel();
    if (!this.certificate.hidden) return void (this.certificate.hidden = true);
    if (this.coach.closeList()) return;
    if (this.report.open || this.season.open) return;
    if (this.hud.closePopover()) return;
    if (this.goals.isOpen) return this.goals.toggle(false);
    if (this.panel.open) return this.panel.close();
    if (this.selectedGuest !== null) return this.selectGuest(null);
    if (this.tool.type === 'route') return this.finishRoute(false);
    if (this.tool.type !== 'none') return this.setTool({ type: 'none' });
    if (this.tab !== 'none') return this.setTab('none');
  }

  private onDown(e: PointerEvent, canvas: HTMLCanvasElement): void {
    canvas.setPointerCapture(e.pointerId);
    this.ptrs.set(e.pointerId, { btn: e.button, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });

    if (this.ptrs.size === 2) {
      // Second finger: switch to pan + pinch and drop whatever the first finger was doing.
      this.stroke = null;
      if (!this.wallGrab) this.backToOldWalls();
      this.wallGrab = this.grab = null;
      this.endSweep();
      this.press = 'gesture';
      this.twist = 0;
      if (this.touch) return this.showWaiting();
      this.view.hideGhost();
      return;
    }
    if (this.ptrs.size > 2) return;

    const panButton = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2);
    // Grab a waiting guest on the island and drag them to a room (Pass 6).
    if (!panButton && this.tool.type === 'none') {
      const g = this.guestView.pickScreen(e.clientX, e.clientY, this.stage.camera, canvas, e.pointerType === 'mouse' ? 18 : 28);
      if (g && g.roomId === null && !g.leaving && (g.state === 'queued' || g.state === 'arriving')) {
        this.ptrs.delete(e.pointerId);
        canvas.releasePointerCapture(e.pointerId);
        this.press = 'none';
        return this.onGuestDown(g.id, e);
      }
    }
    if (panButton || this.tool.type === 'none') {
      this.press = e.button === 2 || (e.pointerType === 'mouse' && e.ctrlKey) ? 'orbit' : 'pan';
      return;
    }
    this.press = 'tool';
    const pt = this.pointAt(e.clientX, e.clientY);
    if (this.touch && this.fingerDown(pt)) return;
    const t = pt && { x: Math.floor(pt.x), y: Math.floor(pt.y) };
    if (this.tool.type === 'route') {
      if (t) this.routeTo(t);
      return;
    }
    if (this.tool.type === 'beach') {
      this.history.begin();
      this.tool.on = null;
      if (t) this.paintBeach(t);
      return;
    }
    if (this.tool.type === 'build' && this.tool.kind === 'mainBuilding') {
      if (pt) {
        this.mainDraw = { from: pt, rect: { ...pt, w: 1, h: 1, a: 0 } };
        this.drawMain(pt);
      }
      return;
    }
    if (this.tool.type === 'demolish') {
      this.history.begin();
      this.sweep = { last: '', done: 0 };
      if (pt) this.previewHover(pt, e.clientX, e.clientY);
      return;
    }
    if (this.tool.type === 'path') this.stroke = pt ? [pt] : null;
    this.previewHover(pt, e.clientX, e.clientY);
  }

  /** One finger with a tool: hold the building or the walls to move them; anywhere else moves the map. True when dealt with. */
  private fingerDown(pt: Pt | null): boolean {
    const t = this.tool;
    if (t.type === 'build' && t.kind === 'mainBuilding') {
      const d = this.mainDraw;
      if (!d || !pt) return false;
      const l = toLocal(d.rect, pt.x, pt.y);
      if (Math.abs(l.x) <= d.rect.w / 2 && Math.abs(l.y) <= d.rect.h / 2) this.wallGrab = pt;
      else this.oldWalls = { from: d.from, rect: d.rect };
      return !!this.wallGrab;
    }
    if (t.type === 'build' || t.type === 'move') {
      if (pt && this.overGhost(pt)) this.grab = { x: this.ghostAt!.x - pt.x, y: this.ghostAt!.y - pt.y };
      else this.press = 'pan';
      return true;
    }
    if (t.type === 'land') this.press = 'pan';
    return t.type === 'land' || t.type === 'demolish';
  }

  /** Drop the walls being drawn; the ones that waited before come back. */
  private backToOldWalls(): { from: Pt; rect: Rect } | null {
    const old = this.touch ? this.oldWalls : null;
    this.oldWalls = null;
    this.mainDraw = old && { ...old };
    // The far corner is the first one mirrored in the middle.
    if (old) this.ghostAt = { x: 2 * old.rect.x - old.from.x, y: 2 * old.rect.y - old.from.y };
    return old;
  }

  private shiftWalls(dx: number, dy: number): void {
    const d = this.mainDraw;
    if (!d) return;
    const to = this.ghostAt ?? d.from;
    d.from = { x: d.from.x + dx, y: d.from.y + dy };
    this.drawMain({ x: to.x + dx, y: to.y + dy });
  }

  private endSweep(): void {
    if (!this.sweep) return;
    this.sweep = null;
    this.history.commit();
  }

  private onMove(e: PointerEvent): void {
    const p = this.ptrs.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse' && this.tool.type !== 'none') this.previewHover(this.pointAt(e.clientX, e.clientY), e.clientX, e.clientY);
      else if (e.pointerType === 'mouse' && this.selectedGuest !== null) this.hoverRoom(e.clientX, e.clientY);
      return;
    }
    const px = p.x;
    const py = p.y;

    if (this.press === 'gesture' && this.ptrs.size >= 2) {
      const [a, b] = [...this.ptrs.values()];
      const midBefore = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const distBefore = Math.hypot(a.x - b.x, a.y - b.y);
      p.x = e.clientX;
      p.y = e.clientY;
      const [a2, b2] = [...this.ptrs.values()];
      const mid = { x: (a2.x + b2.x) / 2, y: (a2.y + b2.y) / 2 };
      const dist = Math.hypot(a2.x - b2.x, a2.y - b2.y);
      this.stage.panScreen(midBefore.x, midBefore.y, mid.x, mid.y);
      if (distBefore > 0) this.stage.zoomAt(dist / distBefore, mid.x, mid.y);
      // Two-finger twist turns the view with your fingers.
      let da = Math.atan2(b2.y - a2.y, b2.x - a2.x) - Math.atan2(b.y - a.y, b.x - a.x);
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      // A little twist is just a pinch: turn only once it's clearly meant.
      const was = Math.abs(this.twist) > 0.2;
      this.twist += da;
      if (was) this.stage.orbit(da, 0);
      return;
    }

    p.x = e.clientX;
    p.y = e.clientY;
    if (this.press === 'orbit') return this.stage.orbit((px - p.x) * 0.006, (p.y - py) * 0.005);
    if (this.press === 'pan') {
      if (this.touch) {
        const now = performance.now();
        const dt = Math.max(8, now - this.swipe.at) / 1000;
        const mix = this.swipe.at && dt < 0.1 ? 0.6 : 0;
        this.swipe = { x: this.swipe.x * mix + ((p.x - px) / dt) * (1 - mix), y: this.swipe.y * mix + ((p.y - py) / dt) * (1 - mix), at: now };
      }
      return this.stage.panScreen(px, py, p.x, p.y);
    }
    if (this.press !== 'tool') return;

    const pt = this.pointAt(e.clientX, e.clientY);
    if (!pt) return;
    if (this.grab) return this.previewBuild({ x: pt.x + this.grab.x, y: pt.y + this.grab.y });
    if (this.wallGrab) {
      this.shiftWalls(pt.x - this.wallGrab.x, pt.y - this.wallGrab.y);
      this.wallGrab = pt;
      return;
    }
    if (this.touch && this.tool.type === 'demolish') {
      if (Math.hypot(p.x - p.sx, p.y - p.sy) > TOUCH_SLOP) this.mark(pt, e.clientX, e.clientY, true);
      return;
    }
    const t = { x: Math.floor(pt.x), y: Math.floor(pt.y) };
    if (this.tool.type === 'route') return this.routeTo(t);
    if (this.tool.type === 'beach') return this.paintBeach(t);
    if (this.mainDraw) return this.drawMain(pt);
    if (this.sweep) {
      if (Math.hypot(p.x - p.sx, p.y - p.sy) > TAP_SLOP) this.bulldoze(pt, e.clientX, e.clientY, true);
      return this.previewHover(pt, e.clientX, e.clientY);
    }
    if (this.stroke) {
      this.stroke.push(pt);
      if (travelled(this.stroke) < 0.4) return;
      return this.showPlan(this.world.planPath(this.strokeLine()));
    }
    this.previewHover(pt, e.clientX, e.clientY);
  }

  private onUp(e: PointerEvent, cancelled = false): void {
    const p = this.ptrs.get(e.pointerId);
    if (!p) return;
    this.ptrs.delete(e.pointerId);
    const press = this.press;
    if (this.ptrs.size > 0) {
      // Lifting one finger of a pinch: wait for the rest without acting.
      if (press === 'gesture') return;
    }
    this.press = 'none';
    if (press === 'gesture') {
      if (this.touch) this.showWaiting();
      else if (e.pointerType !== 'mouse') this.view.hideGhost();
      return;
    }

    const tap = Math.hypot(p.x - p.sx, p.y - p.sy) <= (this.touch ? TOUCH_SLOP : TAP_SLOP);
    const pt = this.pointAt(e.clientX, e.clientY);
    const t = pt && { x: Math.floor(pt.x), y: Math.floor(pt.y) };
    const held = this.grab ?? this.wallGrab;
    this.grab = this.wallGrab = null;
    if (cancelled) {
      this.stroke = null;
      if (!held) this.backToOldWalls();
      this.endSweep();
      if (this.touch) return this.showWaiting();
      return this.view.hideGhost();
    }
    if (press === 'pan' || press === 'orbit') {
      // Laptop: a right click (without dragging) cancels what you're building.
      if (tap && p.btn === 2 && e.pointerType === 'mouse') return this.cancelTool();
      if (tap && this.tool.type === 'none') this.inspect(e.clientX, e.clientY);
      else if (tap && pt && (this.tool.type === 'build' || this.tool.type === 'move')) this.previewBuild(pt);
      else if (tap && t && this.tool.type === 'land') this.pickPlot(t);
      if (this.touch && !tap && press === 'pan' && performance.now() - this.swipe.at < 60 && !this.settings.reduceMotion) this.fling = { x: this.swipe.x, y: this.swipe.y };
      this.swipe.at = 0;
      return;
    }
    if (press !== 'tool') return;
    if (this.touch) {
      if (held) return;
      if (this.tool.type === 'demolish') {
        if (tap && pt) this.mark(pt, e.clientX, e.clientY, false);
        return;
      }
      if (this.tool.type === 'build' && this.tool.kind === 'mainBuilding') {
        // A tap brings the walls you drew here; a drag drew new ones.
        if (tap) {
          const old = this.backToOldWalls();
          if (old && pt) this.shiftWalls(pt.x - old.rect.x, pt.y - old.rect.y);
          else this.showWaiting();
        }
        this.oldWalls = null;
        return this.refreshConfirm();
      }
    }
    switch (this.tool.type) {
      case 'path':
        this.endStroke(tap);
        if (e.pointerType !== 'mouse' && !this.touch) this.view.hideGhost();
        return;
      case 'build':
        if (this.tool.kind === 'mainBuilding') return this.placeMainDrawn();
        if (pt) this.tryBuild(pt);
        if (e.pointerType !== 'mouse') this.view.hideGhost();
        return;
      case 'move':
        if (pt) this.tryMove(pt);
        return;
      case 'beach':
        this.history.commit();
        if (this.tool.on === true && !this.world.beachReached()) this.hud.toast('Guests need a path that touches the beach', 'info');
        return;
      case 'demolish':
        if (pt && tap) this.bulldoze(pt, e.clientX, e.clientY, false);
        this.endSweep();
        if (pt) this.previewHover(pt, e.clientX, e.clientY);
        if (e.pointerType !== 'mouse') this.view.hideGhost();
        return;
      case 'land':
        if (t && tap) this.tryBuyLand(t);
        return;
    }
  }

  private tryBuyLand(t: Tile): void {
    const plot = this.world.plotAt(t.x, t.y);
    if (!plot) return;
    const price = this.world.priceOf(plot.id);
    const r = this.history.run(() => this.world.buyPlot(plot.id));
    if (!r.ok) {
      this.sfx.play('error');
      return this.hud.toast(r.reason);
    }
    this.sfx.play('fanfare');
    this.hud.toast(`New land! ${price.toLocaleString('en-US')} coins`, 'good');
  }
}

/** The autosave, or the copy kept at the start of the day if the autosave can't be read. */
function loadSave(): { save: SaveFile | null; discarded: boolean; note: string } {
  const main = parseSave(store.get(KEYS.save));
  if (main.ok) return { save: main.save, discarded: false, note: main.migrated ? 'Your save was upgraded to this version' : '' };
  const backup = parseSave(store.get(KEYS.backup));
  if (backup.ok) return { save: backup.save, discarded: false, note: 'The last save was damaged: restored the copy from the start of the month' };
  return { save: null, discarded: main.reason === 'too-old', note: '' };
}

function writeSave(s: SaveFile, backup = false): void {
  const prev = backup ? store.get(KEYS.save) : null;
  if (prev) store.set(KEYS.backup, prev);
  store.set(KEYS.save, JSON.stringify(s));
}

/** The profile, or a fresh one; a first run after Pass 4 keeps the topics researched in the old save. */
function loadProfile(imported: string[]): Profile {
  try {
    const raw = store.get(KEYS.profile);
    if (raw) {
      const d = JSON.parse(raw) as ProfileData;
      if (d.version === 1) return new Profile(d);
    }
  } catch {
    /* fall through to a fresh profile */
  }
  const p = new Profile();
  for (const id of imported) p.research.done.add(id);
  return p;
}

/** Where a ray enters an upright box standing on a rectangle, or null if it misses. */
function boxHit(ray: { origin: { x: number; y: number; z: number }; direction: { x: number; y: number; z: number } }, r: Rect, y0: number, y1: number): number | null {
  const o = toLocal(r, ray.origin.x, ray.origin.z);
  const d = toLocal({ x: 0, y: 0, a: r.a }, ray.direction.x, ray.direction.z);
  let near = 0;
  let far = Infinity;
  for (const [p, v, lo, hi] of [
    [o.x, d.x, -r.w / 2, r.w / 2],
    [o.y, d.y, -r.h / 2, r.h / 2],
    [ray.origin.y, ray.direction.y, y0, y1],
  ]) {
    if (Math.abs(v) < 1e-9) {
      if (p < lo || p > hi) return null;
      continue;
    }
    const a = (lo - p) / v;
    const b = (hi - p) / v;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : null;
}
