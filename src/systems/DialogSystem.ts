import { DIALOG_BY_ID } from '../data/dialogs';
import type { Action } from '../data/actions';
import type { DialogChoice, DialogNode, DialogTree } from '../data/dialogs';

/** What the dialog runner needs from the game (kept tiny so it is testable). */
export interface DialogHost {
  /** Run one of a node's or a choice's `effects` (the shared action vocabulary). */
  runAction(action: Action): void;
  getFlag(flag: string): unknown;
  /** Typewriter tick for the given speaker. */
  dialogBlip(speaker: string): void;
  dialogStarted(id: string): void;
  dialogEnded(id: string, outcome: string): void;
  /** What a choice costs this player today (an offer of the day). */
  priceOf?(choice: DialogChoice): number;
  /** Take `amount` of the player's money; false (and nothing taken) when they have less. */
  pay(amount: number): boolean;
  /** The player has all of this thing there is to have (`ITEMS`): it is not sold to them again. */
  owns(item: string): boolean;
  /** A choice was paid for and done. */
  sold?(choice: DialogChoice): void;
}

const CHARS_PER_SECOND = 58;

/**
 * Runs a branching dialog tree: typewriter reveal, node effects, player choices
 * ([1][2][3][4] or click), and an outcome reported when the conversation ends.
 */
export class DialogSystem {
  tree: DialogTree | null = null;
  nodeId = '';
  node: DialogNode | null = null;
  /** Characters revealed so far. */
  shown = 0;
  /** Choices currently offered (after `hideIfFlag` filtering). */
  choices: DialogChoice[] = [];
  hover = -1;
  outcome = '';
  private blipAt = 0;
  private readonly trees: Record<string, DialogTree>;

  constructor(
    private readonly host: DialogHost,
    trees: Record<string, DialogTree> = DIALOG_BY_ID,
  ) {
    this.trees = { ...trees };
  }

  /** A conversation made up while the game runs (a job someone on the street offers). */
  add(tree: DialogTree): void {
    this.trees[tree.id] = tree;
  }
  /** Forget one added with `add` (not while it is being played). */
  remove(id: string): void {
    if (this.tree?.id !== id) delete this.trees[id];
  }
  has(id: string): boolean {
    return id in this.trees;
  }

  get active(): boolean {
    return this.node !== null;
  }
  get typing(): boolean {
    return this.node !== null && this.shown < this.node.text.length;
  }
  get visibleText(): string {
    return this.node ? this.node.text.slice(0, Math.floor(this.shown)) : '';
  }
  /** Choices are only clickable once the line has finished typing. */
  get awaitingChoice(): boolean {
    return this.active && !this.typing && this.choices.length > 0;
  }

  start(id: string): boolean {
    const tree = this.trees[id];
    if (!tree || this.active) return false;
    this.tree = tree;
    this.outcome = '';
    this.host.dialogStarted(id);
    this.enter(tree.start);
    return true;
  }

  private enter(nodeId: string): void {
    const node = this.tree?.nodes[nodeId];
    if (!node) {
      this.end();
      return;
    }
    this.nodeId = nodeId;
    this.node = node;
    // (a shelf's words are not waited for: one thing after another is bought)
    this.shown = node.shelf || node.still ? node.text.length : 0;
    this.blipAt = 0;
    this.hover = -1;
    for (const fx of node.effects ?? []) this.apply(fx);
    this.choices = (node.choices ?? []).filter((c) => !c.hideIfFlag || !this.host.getFlag(c.hideIfFlag));
  }

  /** The node being shown was replaced in its tree (a thing's panel, laid out anew): show it as it is now. */
  refresh(): void {
    if (this.tree && this.node) this.enter(this.nodeId);
  }

  private apply(fx: Action): void {
    if (fx.do === 'outcome') this.outcome = fx.value;
    else this.host.runAction(fx);
  }

  update(dt: number): void {
    const node = this.node;
    if (!node || this.shown >= node.text.length) return;
    this.shown = Math.min(node.text.length, this.shown + CHARS_PER_SECOND * dt);
    if (this.shown >= this.blipAt) {
      this.blipAt = this.shown + 2.6;
      const ch = node.text[Math.floor(this.shown) - 1];
      if (ch && ch !== ' ') this.host.dialogBlip(node.speaker);
    }
  }

  /** Space / Enter / click on the text: finish typing, or move on. */
  advance(): void {
    const node = this.node;
    if (!node) return;
    if (this.typing) {
      this.shown = node.text.length;
      return;
    }
    if (this.choices.length > 0) return; // must pick an answer
    if (node.next) this.enter(node.next);
    else this.end();
  }

  /** Pick answer `index` (0-based). Returns false when it cannot be chosen yet. */
  choose(index: number): boolean {
    if (!this.awaitingChoice) {
      if (this.typing) this.advance();
      return false;
    }
    const c = this.choices[index];
    if (!c) return false;
    if (c.item && this.host.owns(c.item)) {
      // theirs already: the other person says so, nothing is paid
      if (!c.owned) return false;
      this.enter(c.owned);
      return true;
    }
    if (c.price && !this.host.pay(this.host.priceOf?.(c) ?? c.price)) {
      // short of money: the other person says so, nothing happens
      if (c.tooPoor) this.enter(c.tooPoor);
      else this.end();
      return true;
    }
    for (const fx of c.effects ?? []) this.apply(fx);
    if (c.price) this.host.sold?.(c);
    if (c.next) this.enter(c.next);
    else this.end();
    return true;
  }

  end(): void {
    const tree = this.tree;
    this.tree = null;
    this.node = null;
    this.nodeId = '';
    this.choices = [];
    if (tree) this.host.dialogEnded(tree.id, this.outcome);
  }
}
