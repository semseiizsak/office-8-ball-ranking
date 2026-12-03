export type BallPreference = 'solids' | 'stripes' | 'any';

export interface Player {
  id: string;
  name: string;
  department?: string;
  title?: string;
  avatarUrl: string;
  ballPreference: BallPreference;
  /** The ball the player plays under (1-15): the ring on their avatar, their colour in chat. */
  ball?: number;
  /** The restaurant they play for, if any: 'simons', 'travis', 'smashy' or 'buddys'. */
  sponsor?: string;
  /** When the profile photo last changed: once a day, since every photo is stored and printed. */
  avatarChangedAt?: number;
  /** Ball and sponsor are fixed for a season: the season they were fixed for. */
  lockedSeason?: string;
  /** Picked mid-season, worn from the next one ('' for no sponsor). */
  nextBall?: number;
  nextSponsor?: string;
  elo: number;
  peakElo: number;
  wins: number;
  losses: number;
  currentStreak: number; // positive = win streak (e.g. +3), negative = losing streak (e.g. -2)
  bestWinStreak: number;
  breakAndRuns: number;
  recentForm: ('W' | 'L')[];
  /** Timestamp of this player's most recent match, used for dormancy. */
  lastPlayedAt: number | null;
  /**
   * Calling record is not stored on the player. It is rebuilt from the
   * challenges, which already hold the ratings at issue time, the winner and
   * every call cast — see deriveNerve.
   */
  createdAt: string;
}

export interface MatchModifier {
  eightOnBreak: boolean;
  scratchOnEight: boolean;
  tableRun?: boolean;
}

export interface MatchRecord {
  id: string;
  timestamp: number;
  playerAId: string;
  playerAName: string;
  playerBId: string;
  playerBName: string;
  winnerId: string;
  loserId: string;
  playerAEloBefore: number;
  playerAEloAfter: number;
  playerBEloBefore: number;
  playerBEloAfter: number;
  eloDelta: number; // absolute change from the Elo formula, before any bounty
  isUpset: boolean;
  /** Extra rating carried off the crown holder, 0 when no crown changed hands. */
  bountyCollected: number;
  /** Set when the match resolved a standing challenge. */
  challengeId?: string;
  modifiers: MatchModifier;
  /** One reaction per player, keyed by player id. */
  reactions?: Record<string, string>;
  /** Denormalized so the feed can show a count without reading the thread. */
  commentCount?: number;
  /** Which group the winner was on. The loser had the other one. */
  winnerBall?: 'solids' | 'stripes';
  /** Which pocket the 8 ball went in, whoever potted it. Decides the jackpot. */
  lastPocket?: Pocket;
}

/**
 * A doubles game: two against two, on the same ladder as singles.
 *
 * Kept in its own collection rather than as a flavour of MatchRecord, so
 * everything that reads singles (head to head, coins, the cup, the daily
 * match, cards) cannot mistake it for a one on one between two of the four.
 */
export interface DoublesMatchRecord {
  id: string;
  timestamp: number;
  mode: '2v2';
  teamA: [string, string];
  teamB: [string, string];
  winner: 'A' | 'B';
  /** Names at the time, so the feed still reads after somebody leaves. */
  names: Record<string, string>;
  /** Each player's rating around the game, rewritten by the replay. */
  eloBefore: Record<string, number>;
  eloAfter: Record<string, number>;
  /** What each of the four moved by: up for the winners, down for the losers. */
  eloDelta: number;
  isUpset: boolean;
  loggedById?: string;
  /** Set when the game settled a standing doubles challenge. */
  challengeId?: string;
}

export interface MatchComment {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  /** A resized photo or an as-uploaded gif, inlined as a data URI — no storage bucket needed. */
  imageDataUrl: string | null;
  createdAt: number;
}

/**
 * A tap of an emoji on a live match, gone almost as soon as it lands.
 * Nothing worth keeping after the flash on screen, so it isn't a comment.
 */
export interface Cheer {
  id: string;
  playerId: string;
  playerName: string;
  emoji: string;
  createdAt: number;
}

/** A line in the live chat on a match — scrolls with the game, kept only
 * for as long as the challenge document lives. */
export interface ChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: number;
}

/**
 * The office-wide chat. Almost everything in it is people talking; the app
 * itself only speaks up for the rare things the whole room should hear
 * (somebody new joined, a season closed), never for routine results.
 */
export interface LobbyMessage extends ChatMessage {
  kind: 'user' | 'system';
}

export interface EloStakes {
  playerAWinsDelta: number;
  playerBWinsDelta: number;
  playerAWinNewA: number;
  playerAWinNewB: number;
  playerBWinNewB: number;
  playerBWinNewA: number;
  isAUpset: boolean;
  isBUpset: boolean;
}

export type ChallengeStatus =
  | 'pending'
  | 'accepted'
  /** Being played right now. Calls are closed from this point. */
  | 'live'
  | 'declined'
  | 'expired'
  | 'played'
  | 'cancelled';

/** Snapshot of what the match was worth at the moment the challenge was issued. */
export interface ChallengeStakes {
  challengerElo: number;
  opponentElo: number;
  challengerRank: number;
  opponentRank: number;
  challengerWinDelta: number;
  opponentWinDelta: number;
  challengerIsUnderdog: boolean;
  /** Bounty riding on the match because the opponent holds the crown. */
  crownBounty: number;
  /** Wins against each other before this challenge, for the odds. Missing on old challenges. */
  challengerH2H?: number;
  opponentH2H?: number;
}

/** The six pockets seen from above: top/bottom row, left, middle, right. */
export type Pocket = 'tl' | 'tm' | 'tr' | 'bl' | 'bm' | 'br';
export const POCKETS: Pocket[] = ['tl', 'tm', 'tr', 'bl', 'bm', 'br'];

export interface Prediction {
  id: string;
  predictorId: string;
  predictorName: string;
  predictedWinnerId: string;
  createdAt: number;
  /** A call staked as the day's lock, settling for double either way. No longer offered. */
  isLock?: boolean;
  /** Chips put on this call, out of the day's allowance. */
  stake?: number;
  /** Optional tip on the winner's group, which buys into the jackpot. */
  ball?: 'solids' | 'stripes';
  /** With ball, buys a jackpot entry: the pocket the 8 ball will go in. */
  pocket?: Pocket;
}

export interface Challenge {
  id: string;
  challengerId: string;
  challengerName: string;
  opponentId: string;
  opponentName: string;
  status: ChallengeStatus;
  createdAt: number;
  expiresAt: number;
  respondedAt: number | null;
  /** When the match was called on, which is when calling closed. */
  startedAt: number | null;
  stakes: ChallengeStakes;
  matchId: string | null;
  /** Winner the match actually produced, stored so predictions stay auditable. */
  resolvedWinnerId: string | null;
  predictions: Prediction[];
  /**
   * Doubles: two against two. The challenger and the opponent are then the
   * first of each pair and stand for their team; see utils/doubles.
   */
  mode?: '2v2';
  teamA?: [string, string];
  teamB?: [string, string];
}

/**
 * Three places, not five. Logging is a task rather than a destination, so it
 * opens over the arena where the challenges it settles already live, and the
 * roster was the ladder again with an enrol button on it.
 */
export type TabType = 'leaderboard' | 'arena' | 'cup' | 'collection' | 'history';

export interface SeasonStanding {
  playerId: string;
  name: string;
  rank: number;
  elo: number;
  wins: number;
  losses: number;
}

export interface SeasonTitle {
  key: string;
  label: string;
  emoji: string;
  holderId: string;
  holderName: string;
  valueLabel: string;
}

export interface Season {
  id: string;
  number: number;
  name: string;
  startedAt: number;
  /** Null while the season is running. */
  endedAt: number | null;
  /**
   * When the season is due to close, or null for open-ended. The close itself
   * is lazy: the first client to notice the deadline has passed runs it.
   */
  endsAt: number | null;
  /**
   * Rating each player carried into the season. Replaying a season starts from
   * here rather than 1000, so a soft reset survives a later match correction.
   */
  startingElo: Record<string, number>;
  /** Archived only once the season closes. */
  standings: SeasonStanding[];
  titles: SeasonTitle[];
}
