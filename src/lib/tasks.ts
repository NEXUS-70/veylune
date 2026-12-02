import tasksJson from '../../data/tasks/tasks.json' with { type: 'json' };
import type { LetterThread } from './letterSchema';

export type TaskType = 'deliver' | 'return' | 'relight' | 'vigil' | 'reshelve' | 'answer';
export type TaskDifficulty = 'quick' | 'medium' | 'long' | 'ending';

export interface TaskReward {
  wardId?: string;
  pages?: number;
  ledgerLine: string;
}

export interface TaskParams {
  itemLabel?: string;
  pickupChunk?: [number, number];
  allowPickupChunks?: Array<[number, number]>;
  targetChunk?: [number, number];
  targetCount?: number;
  ordered?: boolean;
  requiredSeconds?: number;
  bookKeyPrefix?: string;
  promptSubject?: string;
}

export interface TaskDefinition {
  id: string;
  thread: LetterThread;
  giver: string;
  type: TaskType;
  title: string;
  description: string;
  difficulty: TaskDifficulty;
  unlockOnAnchorId?: string;
  params: TaskParams;
  reward: TaskReward;
}

export interface ActiveTaskState {
  id: string;
  stage: 'find' | 'deliver' | 'progress' | 'waiting_reply';
  progress: number;
  target: number;
  carriedItem: string | null;
  visitedIds: string[];
  startedAtSec: number;
  replyDueAtSec?: number;
}

export interface TaskEngineState {
  active: Record<string, ActiveTaskState>;
  completedIds: string[];
  pages: number;
  carriedItems: string[];
}

export interface PendingReplyLetter {
  taskId: string;
  thread: LetterThread;
  giver: string;
  cx: number;
  cz: number;
}

export type TaskGameEvent =
  | {
      kind: 'letter_read';
      letterId: string;
      anchorId?: string;
      cx: number;
      cz: number;
      sessionSec?: number;
    }
  | { kind: 'drawer_opened'; drawerId: string; cx: number; cz: number; isOpen: boolean }
  | { kind: 'chair_sat'; chairId: string; cx: number; cz: number }
  | { kind: 'light_relit'; lightId: string; cx: number; cz: number }
  | {
      kind: 'vigil_tick';
      dt: number;
      sessionSec: number;
      seated: boolean;
      candleLit: boolean;
      cx: number;
      cz: number;
    }
  | { kind: 'book_opened'; bookKey: string; shelfId: string; cx: number; cz: number }
  | { kind: 'letter_answered'; body: string; cx: number; cz: number; sessionSec: number };

export interface TaskStepResult {
  nextState: TaskEngineState;
  activatedTasks: TaskDefinition[];
  completedTasks: TaskDefinition[];
  ledgerEntries: Array<{ thread: LetterThread; line: string }>;
  spawnedReplies: PendingReplyLetter[];
}

const ALL_TASKS = tasksJson as TaskDefinition[];
const TASK_BY_ID = new Map<string, TaskDefinition>(ALL_TASKS.map((t) => [t.id, t]));

export function getAllTaskDefinitions(): readonly TaskDefinition[] {
  return ALL_TASKS;
}

export function getTaskDefinition(id: string): TaskDefinition | undefined {
  return TASK_BY_ID.get(id);
}

export function createInitialTaskEngineState(): TaskEngineState {
  return {
    active: {},
    completedIds: [],
    pages: 0,
    carriedItems: [],
  };
}

function chunkMatches(
  target: [number, number] | undefined,
  cx: number,
  cz: number
): boolean {
  if (!target) return true;
  return target[0] === cx && target[1] === cz;
}

function chunkAllowed(
  allowed: Array<[number, number]> | undefined,
  fallback: [number, number] | undefined,
  cx: number,
  cz: number
): boolean {
  if (allowed && allowed.length > 0) {
    return allowed.some((c) => c[0] === cx && c[1] === cz);
  }
  return chunkMatches(fallback, cx, cz);
}

export function activateTask(
  state: TaskEngineState,
  taskId: string,
  sessionSec = 0
): { nextState: TaskEngineState; activated: TaskDefinition | null } {
  const def = TASK_BY_ID.get(taskId);
  if (!def) return { nextState: state, activated: null };
  if (state.completedIds.includes(taskId) || state.active[taskId]) {
    return { nextState: state, activated: null };
  }

  let initialStage: ActiveTaskState['stage'] = 'progress';
  let initialCarried: string | null = null;
  let target = 1;
  const nextCarried = [...state.carriedItems];

  if (def.type === 'deliver') {
    initialStage = 'deliver';
    initialCarried = def.params.itemLabel ?? def.title;
    if (!nextCarried.includes(initialCarried)) nextCarried.push(initialCarried);
  } else if (def.type === 'return' || def.type === 'reshelve') {
    initialStage = 'find';
    target = 2;
  } else if (def.type === 'relight') {
    initialStage = 'progress';
    target = def.params.targetCount ?? 3;
  } else if (def.type === 'vigil') {
    initialStage = 'progress';
    target = def.params.requiredSeconds ?? 6;
  } else if (def.type === 'answer') {
    initialStage = 'progress';
    target = 2;
  }

  const nextTask: ActiveTaskState = {
    id: taskId,
    stage: initialStage,
    progress: 0,
    target,
    carriedItem: initialCarried,
    visitedIds: [],
    startedAtSec: sessionSec,
  };

  return {
    nextState: {
      ...state,
      active: { ...state.active, [taskId]: nextTask },
      carriedItems: nextCarried,
    },
    activated: def,
  };
}

function completeTask(
  state: TaskEngineState,
  def: TaskDefinition
): TaskEngineState {
  const nextActive = { ...state.active };
  const removed = nextActive[def.id];
  delete nextActive[def.id];

  const carriedToRemove = removed?.carriedItem ?? def.params.itemLabel;
  const nextCarried = carriedToRemove
    ? state.carriedItems.filter((item) => item !== carriedToRemove)
    : state.carriedItems;

  return {
    active: nextActive,
    completedIds: state.completedIds.includes(def.id)
      ? state.completedIds
      : [...state.completedIds, def.id],
    pages: state.pages + (def.reward.pages ?? 0),
    carriedItems: nextCarried,
  };
}

export function needsTaskTick(state: TaskEngineState): boolean {
  for (const id of Object.keys(state.active)) {
    const def = TASK_BY_ID.get(id);
    if (!def) continue;
    if (def.type === 'vigil' || (def.type === 'answer' && state.active[id].stage === 'waiting_reply')) {
      return true;
    }
  }
  return false;
}

/**
 * Pure data-driven task state reducer for all 6 Phase 2 task types:
 * Deliver, Return, Relight, Vigil, Reshelve, Answer.
 */
export function processTaskEvent(
  state: TaskEngineState,
  event: TaskGameEvent
): TaskStepResult {
  let working = state;
  const activatedTasks: TaskDefinition[] = [];
  const completedTasks: TaskDefinition[] = [];
  const ledgerEntries: Array<{ thread: LetterThread; line: string }> = [];
  const spawnedReplies: PendingReplyLetter[] = [];

  if (event.kind === 'letter_read' && event.anchorId) {
    for (const def of ALL_TASKS) {
      if (def.unlockOnAnchorId === event.anchorId) {
        const res = activateTask(working, def.id, event.sessionSec ?? 0);
        working = res.nextState;
        if (res.activated) activatedTasks.push(res.activated);
      }
    }
  }

  const activeIds = Object.keys(working.active);
  for (const id of activeIds) {
    const task = working.active[id];
    const def = TASK_BY_ID.get(id);
    if (!task || !def) continue;

    if (def.type === 'return') {
      if (
        task.stage === 'find' &&
        event.kind === 'drawer_opened' &&
        event.isOpen &&
        chunkAllowed(def.params.allowPickupChunks, def.params.pickupChunk, event.cx, event.cz)
      ) {
        const label = def.params.itemLabel ?? 'Recovered Object';
        const nextCarried = working.carriedItems.includes(label)
          ? working.carriedItems
          : [...working.carriedItems, label];
        working = {
          ...working,
          carriedItems: nextCarried,
          active: {
            ...working.active,
            [id]: {
              ...task,
              stage: 'deliver',
              progress: 1,
              carriedItem: label,
            },
          },
        };
      } else if (
        task.stage === 'deliver' &&
        (event.kind === 'chair_sat' || event.kind === 'drawer_opened') &&
        chunkMatches(def.params.targetChunk, event.cx, event.cz)
      ) {
        working = completeTask(working, def);
        completedTasks.push(def);
        ledgerEntries.push({ thread: def.thread, line: def.reward.ledgerLine });
      }
    } else if (def.type === 'deliver') {
      if (
        task.stage === 'deliver' &&
        (event.kind === 'chair_sat' ||
          event.kind === 'drawer_opened' ||
          (event.kind === 'letter_read' && event.anchorId !== def.unlockOnAnchorId)) &&
        chunkMatches(def.params.targetChunk, event.cx, event.cz)
      ) {
        working = completeTask(working, def);
        completedTasks.push(def);
        ledgerEntries.push({ thread: def.thread, line: def.reward.ledgerLine });
      }
    } else if (def.type === 'relight') {
      if (
        event.kind === 'light_relit' &&
        !task.visitedIds.includes(event.lightId) &&
        (!def.params.targetChunk ||
          chunkMatches(def.params.targetChunk, event.cx, event.cz) ||
          Math.abs(event.cx - def.params.targetChunk[0]) <= 1)
      ) {
        const nextVisited = [...task.visitedIds, event.lightId];
        const nextProgress = Math.min(task.target, nextVisited.length);
        if (nextProgress >= task.target) {
          working = completeTask(working, def);
          completedTasks.push(def);
          ledgerEntries.push({ thread: def.thread, line: def.reward.ledgerLine });
        } else {
          working = {
            ...working,
            active: {
              ...working.active,
              [id]: {
                ...task,
                progress: nextProgress,
                visitedIds: nextVisited,
              },
            },
          };
        }
      }
    } else if (def.type === 'vigil') {
      if (event.kind === 'vigil_tick') {
        if (event.seated && !event.candleLit) {
          const nextProgress = Math.min(task.target, Number((task.progress + event.dt).toFixed(2)));
          if (nextProgress >= task.target) {
            working = completeTask(working, def);
            completedTasks.push(def);
            ledgerEntries.push({ thread: def.thread, line: def.reward.ledgerLine });
          } else {
            working = {
              ...working,
              active: {
                ...working.active,
                [id]: { ...task, progress: nextProgress },
              },
            };
          }
        } else if (task.progress > 0) {
          working = {
            ...working,
            active: {
              ...working.active,
              [id]: { ...task, progress: 0 },
            },
          };
        }
      }
    } else if (def.type === 'reshelve') {
      if (
        task.stage === 'find' &&
        ((event.kind === 'drawer_opened' && event.isOpen) ||
          (event.kind === 'book_opened' && event.shelfId === 'floor_book'))
      ) {
        const label = def.params.itemLabel ?? 'Misplaced Folio';
        const nextCarried = working.carriedItems.includes(label)
          ? working.carriedItems
          : [...working.carriedItems, label];
        working = {
          ...working,
          carriedItems: nextCarried,
          active: {
            ...working.active,
            [id]: {
              ...task,
              stage: 'deliver',
              progress: 1,
              carriedItem: label,
            },
          },
        };
      } else if (
        task.stage === 'deliver' &&
        event.kind === 'book_opened' &&
        event.shelfId !== 'floor_book'
      ) {
        working = completeTask(working, def);
        completedTasks.push(def);
        ledgerEntries.push({ thread: def.thread, line: def.reward.ledgerLine });
      }
    } else if (def.type === 'answer') {
      if (
        task.stage === 'progress' &&
        event.kind === 'letter_answered' &&
        event.body.trim().length > 0
      ) {
        const delay = def.params.requiredSeconds ?? 20;
        working = {
          ...working,
          active: {
            ...working.active,
            [id]: {
              ...task,
              stage: 'waiting_reply',
              progress: 1,
              replyDueAtSec: event.sessionSec + delay,
            },
          },
        };
      } else if (
        task.stage === 'waiting_reply' &&
        event.kind === 'vigil_tick' &&
        task.replyDueAtSec !== undefined &&
        event.sessionSec >= task.replyDueAtSec
      ) {
        working = completeTask(working, def);
        completedTasks.push(def);
        ledgerEntries.push({ thread: def.thread, line: def.reward.ledgerLine });
        spawnedReplies.push({
          taskId: def.id,
          thread: def.thread,
          giver: def.giver,
          cx: event.cx,
          cz: event.cz,
        });
      }
    }
  }

  return {
    nextState: working,
    activatedTasks,
    completedTasks,
    ledgerEntries,
    spawnedReplies,
  };
}
