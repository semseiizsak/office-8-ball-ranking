import { Challenge, ChallengeStakes, Player } from '../types';
import { calculateDoublesElo, teamRating } from './elo';

/**
 * A doubles challenge is an ordinary challenge with two teams on it. The
 * challenger and the opponent are the first of each pair and stand for their
 * team everywhere a side is named: a call on the challenger is a call on the
 * challenger's team. These helpers answer the questions that differ: who is
 * actually playing, and on which side.
 */
type Sides = Pick<Challenge, 'challengerId' | 'opponentId' | 'mode' | 'teamA' | 'teamB'>;

export const isDoublesChallenge = (challenge: Pick<Challenge, 'mode' | 'teamA' | 'teamB'>): challenge is Challenge & { teamA: [string, string]; teamB: [string, string] } =>
  challenge.mode === '2v2' && !!challenge.teamA && !!challenge.teamB;

export const challengerSide = (challenge: Sides): string[] => (isDoublesChallenge(challenge) ? challenge.teamA : [challenge.challengerId]);
export const opponentSide = (challenge: Sides): string[] => (isDoublesChallenge(challenge) ? challenge.teamB : [challenge.opponentId]);
export const challengePlayers = (challenge: Sides): string[] => [...challengerSide(challenge), ...opponentSide(challenge)];
export const isInChallenge = (challenge: Sides, playerId: string): boolean => challengePlayers(challenge).includes(playerId);
export const onChallengerSide = (challenge: Sides, playerId: string): boolean => challengerSide(challenge).includes(playerId);
export const onOpponentSide = (challenge: Sides, playerId: string): boolean => opponentSide(challenge).includes(playerId);

/**
 * A pair's name on a card: "Anna & Ben". Held together with non-breaking
 * spaces, because names are shortened to their first word all over the app
 * and a team must not be cut down to one of its two players.
 */
export const teamLabel = (team: Array<Pick<Player, 'name'>>): string => team.map((player) => player.name.split(' ')[0]).join(' & ');

/** What a doubles challenge is worth, frozen when it goes out. No bounty rides on doubles. */
export function doublesStakes(teamA: [Player, Player], teamB: [Player, Player]): ChallengeStakes {
  const a: [number, number] = [teamA[0].elo, teamA[1].elo];
  const b: [number, number] = [teamB[0].elo, teamB[1].elo];
  return {
    challengerElo: Math.round(teamRating(a)),
    opponentElo: Math.round(teamRating(b)),
    challengerRank: 0,
    opponentRank: 0,
    challengerWinDelta: calculateDoublesElo(a, b, 'A').delta,
    opponentWinDelta: calculateDoublesElo(a, b, 'B').delta,
    challengerIsUnderdog: teamRating(a) < teamRating(b),
    crownBounty: 0,
  };
}
