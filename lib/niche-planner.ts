import type { LaunchBoardStatus, PlannerProgress, PlannerTask, PlannerWeek } from '@/lib/niche-types';

export class PlannerValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlannerValidationError';
  }
}

const statuses: LaunchBoardStatus[] = ['Idea', 'Validating', 'Listed', 'Selling'];
const text = (value: unknown, fallback = '', max = 1000) => typeof value === 'string' ? value.slice(0, max) : fallback;
const metric = (value: unknown) => text(value, '', 30);
const safeToolHref = (value: unknown) => {
  const href = text(value, '/seller/studio', 500);
  // Planner links are intentionally limited to real ApplyKit destinations.
  // Besides blocking external URLs, reject backslashes and other URL-parser
  // ambiguity rather than relying on a startsWith('/') check alone.
  if (href === '/brand-kit' || href === '/seller/studio' || href.startsWith('/seller/studio?')) {
    return href;
  }
  return '/seller/studio';
};

function sanitizeTask(value: unknown, index: number): PlannerTask {
  if (!value || typeof value !== 'object') throw new PlannerValidationError('Each daily planner task must be an object.');
  const task = value as Partial<PlannerTask>;
  return {
    id: text(task.id, `day-${index + 1}`, 100),
    title: text(task.title, `Day ${index + 1}`, 160),
    description: text(task.description, '', 1200),
    toolHref: safeToolHref(task.toolHref),
    toolLabel: text(task.toolLabel, 'Open ApplyKit tool', 120),
    done: task.done === true,
    notes: text(task.notes, '', 1200),
  };
}

function sanitizeWeek(value: unknown, index: number): PlannerWeek {
  if (!value || typeof value !== 'object') throw new PlannerValidationError('Each weekly planner row must be an object.');
  const week = value as Partial<PlannerWeek>;
  const metrics: Partial<PlannerWeek['metrics']> = week.metrics && typeof week.metrics === 'object' ? week.metrics : {};
  return {
    week: index + 1,
    publishRhythm: text(week.publishRhythm, '', 1200),
    engagement: text(week.engagement, '', 1200),
    metrics: {
      views: metric(metrics.views),
      saves: metric(metrics.saves),
      clicks: metric(metrics.clicks),
      sales: metric(metrics.sales),
    },
    keywordPriceAdjustment: text(week.keywordPriceAdjustment, '', 1200),
    reorderWinner: text(week.reorderWinner, '', 1200),
    done: week.done === true,
  };
}

/** Validate and bound account-supplied planner JSON before it reaches the database. */
export function sanitizePlanner(value: unknown): PlannerProgress {
  if (!value || typeof value !== 'object') throw new PlannerValidationError('Planner progress must be an object.');
  const planner = value as Partial<PlannerProgress>;
  if (!Array.isArray(planner.daily) || planner.daily.length !== 7) {
    throw new PlannerValidationError('The daily validation sprint must contain exactly seven tasks.');
  }
  if (!Array.isArray(planner.weekly) || planner.weekly.length !== 4) {
    throw new PlannerValidationError('The weekly operating planner must contain exactly four weeks.');
  }
  const board: Partial<PlannerProgress['launchBoard']> = planner.launchBoard && typeof planner.launchBoard === 'object' ? planner.launchBoard : {};
  const status = statuses.includes(board.status as LaunchBoardStatus) ? board.status as LaunchBoardStatus : 'Idea';
  const serialized = JSON.stringify(planner);
  if (serialized.length > 100_000) throw new PlannerValidationError('Planner progress is too large to save.');
  const daily = planner.daily.map(sanitizeTask);
  if (new Set(daily.map((task) => task.id)).size !== daily.length) {
    throw new PlannerValidationError('Daily planner task IDs must be unique.');
  }
  return {
    daily,
    weekly: planner.weekly.map(sanitizeWeek),
    launchBoard: {
      status,
      updatedAt: typeof board.updatedAt === 'string' && board.updatedAt.length <= 40 ? board.updatedAt : null,
    },
  };
}

/** Merge saved checkboxes/notes into a fresh server template without trusting old tool links. */
export function mergePlanner(template: PlannerProgress, saved?: PlannerProgress | null): PlannerProgress {
  const cleanTemplate = sanitizePlanner(template);
  if (!saved) return cleanTemplate;
  const cleanSaved = sanitizePlanner(saved);
  const savedTasks = new Map(cleanSaved.daily.map((task) => [task.id, task]));
  const savedWeeks = new Map(cleanSaved.weekly.map((week) => [week.week, week]));
  return {
    daily: cleanTemplate.daily.map((task) => {
      const previous = savedTasks.get(task.id);
      return previous ? { ...task, done: previous.done, notes: previous.notes } : task;
    }),
    weekly: cleanTemplate.weekly.map((week) => {
      const previous = savedWeeks.get(week.week);
      return previous ? { ...week, ...previous, week: week.week } : week;
    }),
    launchBoard: cleanSaved.launchBoard,
  };
}

export function clonePlanner(planner: PlannerProgress): PlannerProgress {
  return sanitizePlanner(planner);
}
