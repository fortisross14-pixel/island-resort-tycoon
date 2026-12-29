import { isUpgrade } from '../sim/upgrades';
import { BRANCHES, BRANCH_LIST, NODES, type Branch, type NodeStatus, type ResearchNode } from '../sim/research';

/**
 * The research trees (Pass 10), shared by the home screen and the Business panel: a tab per
 * tree, topics in columns by depth, joined by lines that light up as you go.
 */

type Row = { node: ResearchNode; status: NodeStatus };

const W = 188;
const H = 86;
const GX = 34;
const GY = 12;
const ICON: Record<Branch, string> = { rooms: '🛏️', food: '🍽️', decor: '🎨', nature: '🌿', fun: '🎉', resort: '🛎️' };

interface Spot {
  col: number;
  row: number;
}

const layouts = new Map<Branch, { at: Map<string, Spot>; cols: number; rows: number }>();

/** Each topic stands to the right of the one it grows from; branches stack down. */
export function layoutOf(branch: Branch) {
  const had = layouts.get(branch);
  if (had) return had;
  const nodes = NODES.filter((n) => n.branch === branch);
  const parent = (n: ResearchNode) => n.needs?.find((id) => nodes.some((m) => m.id === id));
  const at = new Map<string, Spot>();
  let next = 0;
  const place = (n: ResearchNode, col: number) => {
    const row = next;
    at.set(n.id, { col, row });
    const kids = nodes.filter((m) => parent(m) === n.id);
    kids.forEach((k, i) => {
      if (i) next++;
      place(k, col + 1);
    });
  };
  for (const n of nodes.filter((m) => !parent(m))) {
    place(n, 0);
    next++;
  }
  const out = { at, cols: Math.max(...[...at.values()].map((s) => s.col)) + 1, rows: next };
  layouts.set(branch, out);
  return out;
}

export function tabsHtml(rows: Row[], branch: Branch): string {
  return `<nav class="rt-tabs" role="tablist">${BRANCH_LIST.map((b) => {
    const mine = rows.filter((r) => r.node.branch === b);
    const done = mine.filter((r) => r.status.state === 'done').length;
    const ready = mine.some((r) => r.status.state === 'available');
    return `<button role="tab" data-branch="${b}" aria-selected="${b === branch}" class="b-${b} ${b === branch ? 'on' : ''}"><span>${ICON[b]} ${BRANCHES[b]}</span><small>${done}/${mine.length}${ready ? '<i title="Something you can research"></i>' : ''}</small></button>`;
  }).join('')}</nav>`;
}

export function treeHtml(rows: Row[], branch: Branch): string {
  const { at, cols, rows: n } = layoutOf(branch);
  const done = new Set(rows.filter((r) => r.status.state === 'done').map((r) => r.node.id));
  const x = (c: number) => c * (W + GX);
  const y = (r: number) => r * (H + GY);
  const lines: string[] = [];
  const cards = rows
    .filter((r) => r.node.branch === branch)
    .map(({ node, status }) => {
      const s = at.get(node.id)!;
      for (const id of node.needs ?? []) {
        const p = at.get(id);
        if (!p) continue;
        const [x0, y0, x1, y1] = [x(p.col) + W, y(p.row) + H / 2, x(s.col), y(s.row) + H / 2];
        const mid = x0 + GX / 2;
        lines.push(`<path class="${done.has(id) ? 'lit' : ''}" d="M${x0} ${y0}H${mid}V${y1}H${x1}"/>`);
      }
      const missing = (node.needs ?? []).filter((id) => !done.has(id));
      // Only say what the lines don't: a topic from another tree, or a rating.
      const other = missing.map((id) => NODES.find((m) => m.id === id)!).filter((m) => m.branch !== branch);
      const foot =
        status.state === 'done'
          ? '<span class="state done">✓ Done</span>'
          : status.state === 'available'
            ? `<span class="state go">${node.cost} XP</span>`
            : `<span class="state">🔒 ${other.length ? `${other.map((m) => m.name).join(', ')} (${BRANCHES[other[0].branch]})` : missing.length || !status.reason.includes('★') ? `${node.cost} XP` : status.reason.replace('Needs a ', '')}</span>`;
      const why = status.state === 'locked' ? ` ${status.reason}.` : '';
      return `<button class="topic ${status.state} b-${node.branch}" data-node="${node.id}" ${status.state === 'done' ? 'disabled' : ''} aria-label="${node.name}: ${node.blurb}.${why}" title="${why.trim()}" style="left:${x(s.col)}px;top:${y(s.row)}px"><b>${node.name}</b><small>${node.blurb}</small>${isUpgrade(node.id) ? `<span class="rt-foot">${foot}<em>Upgrade</em></span>` : foot}</button>`;
    })
    .join('');
  const [w, h] = [cols * (W + GX) - GX, n * (H + GY) - GY];
  return `<div class="rt-scroll"><div class="rt" style="width:${w}px;height:${h}px"><svg width="${w}" height="${h}" aria-hidden="true">${lines.sort((a) => (a.includes('lit') ? 1 : -1)).join('')}</svg>${cards}</div></div>`;
}
