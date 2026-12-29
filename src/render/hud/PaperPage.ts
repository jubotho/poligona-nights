import type { DailyMission } from '../../data/daily';
import { TEXT } from '../../data/text';
import { DAILY_CHOICE } from '../../game/PausePage';
import type { DailyState } from '../../game/DailyPaper';
import type { Slot } from '../../game/Slot';
import { artImage } from '../artImage';
import { DISPLAY, MONO, UI, fit } from './kit';
import type { HudKit } from './kit';

/** Sizes before the HUD's scale (and before shrinking to fit a small screen). */
const WIDTH = 860;
const HEAD = 104;
const ROW = 74;
/** The city's goal of the day, between the head and the missions. */
const CITY = 62;
const FOOT = 74;
/** The way into play as the paper lies open before a player who came in, in pixels: never shrunk with the sheet. */
const GO = { gap: 14, tall: 58, sideTall: 92, sideWide: 136, maxWide: 230 };
const SERIF = 'Georgia, "Times New Roman", serif';
const PAPER = '#efe7d3';
const INK = '#1d1a16';
const FADED = 'rgba(29,26,22,0.62)';
const RED = '#a8242c';
const GOLD = '#8a6508';

const LABEL: Record<DailyState, string> = {
  open: TEXT.daily.play, playing: TEXT.daily.drop, done: TEXT.daily.done, busy: TEXT.daily.busy, missing: TEXT.daily.missing,
};

/**
 * The daily paper over the pause screen (pause → ВЕСТНИК): a sheet with the true headline of
 * each mission of the issue, the story made up from it, what it pays, and its button: play it,
 * or give up the one being played. Over them the city's goal of the day and how far everyone
 * is with it; under them how far the issue's stamp is, and the album. As they come in, the way
 * into play is one big button off the sheet, so that nobody wonders how to go on.
 * The buttons' choices go to `slot.page`.
 */
export class PaperPage {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k;
    const { issue, stamps } = me.daily;
    c.fillStyle = 'rgba(6,5,16,0.94)';
    c.fillRect(0, 0, w, h);
    const left = 12 + k.inset.l,
      right = w - 12 - k.inset.r,
      top = 8 + k.inset.t,
      bottom = h - 8 - k.inset.b;
    const tall = HEAD + CITY + ROW * issue.missions.length + FOOT;
    // the big button goes under the sheet, or beside it where that leaves the sheet larger (a phone lying sideways)
    const go = me.page.greeting;
    // the story's picture comes after the paper: asked for now, it is here by then
    const cover = go && me.page.story?.cover;
    if (cover) artImage(cover);
    const scale = (wide: number, high: number): number => Math.min(k.u, (right - left - wide) / WIDTH, (bottom - top - high) / tall);
    const under = scale(0, go ? GO.tall + GO.gap : 0);
    const beside = go ? scale(GO.sideWide + GO.gap, 0) : 0;
    const side = beside > under;
    const u = side ? beside : under;
    const pw = WIDTH * u;
    const goW = side ? Math.min(GO.maxWide, right - left - pw - GO.gap) : Math.min(pw, GO.maxWide * 1.6);
    const x0 = (left + right - pw - (side ? goW + GO.gap : 0)) / 2;
    const y0 = top + Math.max(0, (bottom - top - tall * u - (go && !side ? GO.tall + GO.gap : 0)) / 2);
    const pad = 22 * u;

    c.fillStyle = PAPER;
    c.fillRect(x0, y0, pw, tall * u);
    // the head: the paper's name between two rules, the day and the note under it
    k.text(c, TEXT.daily.title, x0 + pw / 2, y0 + 54 * u, `${50 * u}px ${DISPLAY}`, INK, 'center', false);
    c.fillStyle = INK;
    c.fillRect(x0 + pad, y0 + 66 * u, pw - 2 * pad, 2.5 * u);
    c.fillRect(x0 + pad, y0 + 91 * u, pw - 2 * pad, u);
    k.text(c, TEXT.daily.date(issue.date), x0 + pad, y0 + 84 * u, `700 ${12.5 * u}px ${MONO}`, INK, 'left', false);
    k.text(c, TEXT.daily.note, x0 + pw - pad, y0 + 84 * u, `italic ${12.5 * u}px ${SERIF}`, FADED, 'right', false);

    this.city(c, me, x0 + pad, y0 + HEAD * u, pw - 2 * pad, u);
    issue.missions.forEach((m, i) => this.row(c, me, m, x0 + pad, y0 + (HEAD + CITY + i * ROW) * u, pw - 2 * pad, u));

    // the stamp, the album, and back
    const fy = y0 + (HEAD + CITY + issue.missions.length * ROW) * u;
    k.text(c, this.stampLine(me), x0 + pad, fy + 30 * u, `700 ${17 * u}px ${SERIF}`, RED, 'left', false);
    k.text(c, TEXT.daily.album(stamps.all, stamps.gold), x0 + pad, fy + 52 * u, `${13 * u}px ${UI}`, FADED, 'left', false);
    if (side) this.toGame(c, me, x0 + pw + GO.gap, y0 + (tall * u - GO.sideTall) / 2, goW, GO.sideTall);
    else if (go) this.toGame(c, me, x0 + (pw - goW) / 2, y0 + tall * u + GO.gap, goW, GO.tall);
    else this.button(c, me, 'page_back', TEXT.stats.back, x0 + pw - pad - 150 * u, fy + 34 * u, 150 * u, u, INK, PAPER);
  }

  /** The big button into play, its word as large as the button lets it be. */
  private toGame(c: CanvasRenderingContext2D, me: Slot, x: number, y: number, w: number, h: number): void {
    c.font = `700 10px ${UI}`;
    const px = Math.min(26, (10 * (w - 24)) / c.measureText(TEXT.daily.toGame).width);
    this.k.button(c, me, 'page_back', TEXT.daily.toGame, x, y, w, h, true, px / this.k.u);
  }

  /** The city's goal: what everyone does together today, how far they are, and what this player gave. */
  private city(c: CanvasRenderingContext2D, me: Slot, x: number, y: number, w: number, u: number): void {
    const k = this.k;
    const { count, reached, city } = me.g.city.state;
    const T = TEXT.daily.city;
    // wide enough for the line under the bar (what they gave, what each is paid)
    const bw = (k.touch ? 230 : 310) * u;
    const room = w - bw - 18 * u;
    c.fillStyle = 'rgba(168,36,44,0.08)';
    c.fillRect(x - 8 * u, y - 4 * u, w + 16 * u, (CITY - 6) * u);
    k.text(c, T.kicker, x, y + 11 * u, `700 ${(k.touch ? 12 : 10.5) * u}px ${MONO}`, RED, 'left', false);
    c.font = `700 ${17 * u}px ${SERIF}`;
    k.text(c, fit(c, city.title, room), x, y + 30 * u, c.font, INK, 'left', false);
    // a small screen shows less, larger: what the player gave and gets, not the goal's own line
    const mine = `${T.mine(me.g.city.given(me))} · ${T.prize(city.reward)}`;
    c.font = `${(k.touch ? 14.5 : 12.5) * u}px ${UI}`;
    k.text(c, fit(c, k.touch ? mine : city.text, room), x, y + 48 * u, c.font, FADED, 'left', false);
    // the bar: how far the city is
    const bx = x + w - bw,
      by = y + 18 * u,
      bh = 14 * u;
    k.text(c, reached ? T.done : T.of(count, city.goal), x + w, y + 11 * u, `700 ${12.5 * u}px ${MONO}`, reached ? GOLD : INK, 'right', false);
    c.fillStyle = 'rgba(29,26,22,0.16)';
    c.fillRect(bx, by, bw, bh);
    c.fillStyle = reached ? GOLD : RED;
    c.fillRect(bx, by, bw * Math.min(1, count / Math.max(1, city.goal)), bh);
    c.font = `${11.5 * u}px ${UI}`;
    if (!k.touch) k.text(c, fit(c, mine, bw), x + w, y + 47 * u, c.font, FADED, 'right', false);
  }

  private stampLine(me: Slot): string {
    const { toStamp, toGold } = me.daily;
    return toStamp > 0 ? TEXT.daily.toStamp(toStamp) : toGold > 0 ? TEXT.daily.toGold(toGold) : TEXT.daily.gold;
  }

  private row(c: CanvasRenderingContext2D, me: Slot, m: DailyMission, x: number, y: number, w: number, u: number): void {
    const k = this.k;
    const state = me.daily.stateOf(m.kind);
    const bw = 150 * u;
    const room = w - bw - 18 * u;
    if (state === 'done') {
      c.fillStyle = 'rgba(184,134,11,0.13)';
      c.fillRect(x - 8 * u, y - 2 * u, w + 16 * u, (ROW - 4) * u);
    }
    // what kind it is and where the headline was read; the headline; the mission made up from it
    k.text(c, `${TEXT.daily.kinds[m.kind]}  ·  ${m.source.name}`, x, y + 13 * u, `700 ${10.5 * u}px ${MONO}`, RED, 'left', false);
    c.font = `700 ${18 * u}px ${SERIF}`;
    k.text(c, fit(c, m.headline, room), x, y + 34 * u, c.font, INK, 'left', false);
    c.font = `${13.5 * u}px ${UI}`;
    k.text(c, fit(c, `„${m.quest.title}“ — ${m.quest.tagline}`, room), x, y + 54 * u, c.font, FADED, 'left', false);
    c.fillStyle = 'rgba(29,26,22,0.22)';
    c.fillRect(x, y + (ROW - 7) * u, w, u);

    const bx = x + w - bw,
      cy = y + 40 * u;
    k.text(c, `$${m.quest.reward.toLocaleString('en-US')}`, x + w, y + 13 * u, `700 ${12.5 * u}px ${MONO}`, state === 'done' ? GOLD : INK, 'right', false);
    if (state === 'open') this.button(c, me, DAILY_CHOICE + m.kind, LABEL.open, bx, cy, bw, u, RED, '#ffffff');
    else if (state === 'playing') this.button(c, me, DAILY_CHOICE + m.kind, LABEL.playing, bx, cy, bw, u, INK, PAPER);
    else k.text(c, LABEL[state], x + w, cy + 5 * u, `700 ${13 * u}px ${UI}`, state === 'done' ? GOLD : FADED, 'right', false);
  }

  /** A button of the sheet, `cy` its middle; what a finger may touch is as tall as the rows allow, up to 44 px. */
  private button(c: CanvasRenderingContext2D, me: Slot, id: string, label: string, x: number, cy: number, w: number, u: number, back: string, front: string): void {
    const h = 32 * u;
    const m = me.input.mouse;
    const touch = this.k.touch ? Math.max(h, Math.min(44, ROW * u)) : h;
    const rect = { x, y: cy - touch / 2, w, h: touch };
    const hover = m.x >= x && m.x <= x + w && m.y >= rect.y && m.y <= rect.y + touch;
    c.globalAlpha = hover ? 0.8 : 1;
    c.fillStyle = back;
    c.fillRect(x, cy - h / 2, w, h);
    c.globalAlpha = 1;
    this.k.text(c, label, x + w / 2, cy + 5.5 * u, `700 ${15 * u}px ${UI}`, front, 'center', false);
    me.ui.buttons.push({ id, rect });
  }
}
