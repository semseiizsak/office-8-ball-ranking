import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dices, QrCode, RotateCw, Trophy } from 'lucide-react';
import { Challenge, ChallengeStakes, DoublesMatchRecord, MatchRecord, Player, Pocket, Season } from './types';
import { poolService } from './services/poolService';
import { announceJackpot, notifyMany } from './services/notifications';
import { jackpotTakers, withHeadToHead } from './utils/chips';
import { deriveLeagueInsights, matchesInSeason, IMPLICIT_SEASON } from './utils/league';
import { previewStakes } from './utils/stakes';
import { hardRefresh } from './utils/refresh';
import { Ball } from './components/ui';
import { LeaderboardView } from './components/LeaderboardView';
import { KioskStartMatchSheet } from './components/KioskStartMatchSheet';
import { isDoublesChallenge } from './utils/doubles';
import { ActiveChallengeTeaser, KioskChallengesSheet } from './components/KioskChallenges';
import { KioskLiveMatch } from './components/KioskLiveMatch';
import { KioskLastMatch } from './components/KioskLastMatch';
import { KioskJoinQr } from './components/KioskJoinQr';
import { KioskDiceModal } from './components/KioskDiceModal';
import { KioskScreensaver } from './components/KioskScreensaver';
import { KioskCupSignup } from './components/KioskCupSignup';
import { Tournament, weekTournament } from './utils/tournament';
import { AddPlayerModal } from './components/AddPlayerModal';
import { DuelAcceptedOverlay } from './components/DuelAcceptedOverlay';

/** How long to wait for the first load before telling the wall it is not coming. */
const LOAD_TIMEOUT_MS = 15_000;
/** Nobody reloads a wall-mounted tablet — pull a fresh build on its own schedule. */
const AUTO_REFRESH_MS = 6 * 3_600_000;
/** How soon to retry on its own after a failed load, since no one is standing here to tap it. */
const RETRY_AFTER_MS = 30_000;
/** How long the kiosk sits untouched before the screensaver takes over. */
const IDLE_AFTER_MS = 3 * 60_000;

/**
 * The tablet on the wall: nobody is "signed in" to it, so there is no profile,
 * no identity, no tabs — just the standings everyone can see, a way to put an
 * already-agreed challenge on the table, and the one-tap flow for a game
 * nobody called out in advance. Whatever goes live — from here or a phone —
 * takes over the screen the same way it would in the real app, minus the
 * parts that only make sense from somebody's own phone: betting chips,
 * chatting, and logging a result all stay identity-bound.
 */
export default function KioskApp() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [doubles, setDoubles] = useState<DoublesMatchRecord[]>([]);
  useEffect(() => poolService.subscribeToDoublesMatches(setDoubles, (error) => console.warn('Doubles not loaded:', error)), []);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());

  const [showStartMatch, setShowStartMatch] = useState(false);
  const [showChallenges, setShowChallenges] = useState(false);
  const [showAddPlayer, setShowAddPlayer] = useState(false);
  const [showJoinQr, setShowJoinQr] = useState(false);
  const [showDice, setShowDice] = useState(false);
  const [acceptedDuel, setAcceptedDuel] = useState<Challenge | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  /** Set when someone backs out of watching a live match to check the ladder instead. */
  const [manualLadder, setManualLadder] = useState(false);
  /** The two rows to highlight on the ladder right after a kiosk-logged result. */
  const [kioskLeaderboardChanges, setKioskLeaderboardChanges] = useState<Record<string, 'reordered'>>({});
  /** The roster right before that result, so the ladder can animate rows sliding into their new ranks. */
  const [previousPlayers, setPreviousPlayers] = useState<Player[] | undefined>(undefined);
  const [isIdle, setIsIdle] = useState(false);
  /** This week's cup, followed live only while its sign-ups are open (one document). */
  const [cup, setCup] = useState<Tournament | null>(null);
  /** Every weekly cup, for the idle screen: read when it comes on, a handful of documents. */
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [showCupSignup, setShowCupSignup] = useState(false);
  const idleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const withTimeout = <T,>(work: Promise<T>): Promise<T> =>
      Promise.race([
        work,
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('Timed out reaching the league database.')), LOAD_TIMEOUT_MS)
        ),
      ]);

    const liveFeeds: Array<() => void> = [];
    const firstFromServer = <T,>(
      subscribe: (onChange: (items: T[], fromServer: boolean) => void, onError: (error: Error) => void) => () => void,
      set: (items: T[]) => void
    ) =>
      new Promise<T[]>((resolve, reject) => {
        liveFeeds.push(
          subscribe((items, fromServer) => {
            if (cancelled) return;
            set(items);
            if (fromServer) resolve(items);
          }, reject)
        );
      });

    (async () => {
      try {
        const [loadedPlayers, , , loadedSeasons] = await withTimeout(
          Promise.all([
            poolService.getPlayers(),
            firstFromServer(poolService.subscribeToMatches, setMatches),
            firstFromServer(poolService.subscribeToChallenges, setChallenges),
            poolService.getSeasons(),
          ])
        );
        if (cancelled) return;
        setPlayers(loadedPlayers);
        setSeasons(loadedSeasons);
        setIsLoading(false);
      } catch (error) {
        if (cancelled) return;
        console.error('Kiosk load failed:', error);
        setLoadError(error instanceof Error ? error.message : 'Could not reach the league database.');
        setIsLoading(false);
        window.setTimeout(() => !cancelled && hardRefresh(), RETRY_AFTER_MS);
      }
    })();

    return () => {
      cancelled = true;
      liveFeeds.forEach((unsubscribe) => unsubscribe());
    };
  }, []);

  // A wall display has nobody to notice the clock stopped.
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Pulls a new deploy on its own — this tablet runs unattended.
  useEffect(() => {
    const timer = window.setInterval(() => void hardRefresh(), AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Keeps the screen awake where the browser supports it; re-requested
  // whenever the tab regains visibility, since a lock is dropped when it hides.
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  useEffect(() => {
    const request = async () => {
      try {
        const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } };
        wakeLockRef.current = (await nav.wakeLock?.request('screen')) ?? null;
      } catch (error) {
        console.warn('Wake lock not held:', error);
      }
    };
    void request();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void wakeLockRef.current?.release().catch(() => undefined);
    };
  }, []);

  // Nobody stands at a wall display — the screensaver is the only thing that
  // notices it has been sitting untouched.
  const isIdleRef = useRef(false);
  isIdleRef.current = isIdle;
  useEffect(() => {
    const resetIdle = () => {
      // The tap that wakes the screen only wakes it — it must not land on
      // whatever button happens to sit under the finger on the start screen.
      if (isIdleRef.current) {
        isIdleRef.current = false;
        const swallow = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
        };
        window.addEventListener('click', swallow, true);
        window.setTimeout(() => window.removeEventListener('click', swallow, true), 500);
      }
      setIsIdle(false);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => setIsIdle(true), IDLE_AFTER_MS);
    };
    resetIdle();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'touchstart', 'mousemove', 'keydown'];
    events.forEach((event) => window.addEventListener(event, resetIdle));
    return () => {
      events.forEach((event) => window.removeEventListener(event, resetIdle));
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, []);

  const currentSeason = useMemo(() => seasons.find((season) => season.endedAt === null) ?? IMPLICIT_SEASON, [seasons]);
  const seasonMatches = useMemo(() => matchesInSeason(matches, currentSeason), [matches, currentSeason]);
  const league = useMemo(
    () => deriveLeagueInsights(players, seasonMatches, challenges, clock, currentSeason.startingElo, matchesInSeason(doubles, currentSeason)),
    [players, seasonMatches, challenges, currentSeason, clock, doubles]
  );

  const liveChallenge = useMemo(() => challenges.find((challenge) => challenge.status === 'live') ?? null, [challenges]);
  const activeChallenges = useMemo(
    () =>
      challenges
        .filter((challenge) => challenge.status === 'accepted' || challenge.status === 'pending')
        .sort((left, right) => {
          if (left.status !== right.status) return left.status === 'accepted' ? -1 : 1;
          return right.predictions.length - left.predictions.length || right.createdAt - left.createdAt;
        }),
    [challenges]
  );

  // A fresh live match (or the lack of one) always wins over a manual peek at
  // the ladder — that override is only for the match already on screen.
  const prevLiveIdRef = useRef<string | null>(null);
  useEffect(() => {
    const id = liveChallenge?.id ?? null;
    if (id !== prevLiveIdRef.current) {
      prevLiveIdRef.current = id;
      setManualLadder(false);
    }
  }, [liveChallenge?.id]);

  const showingLive = Boolean(liveChallenge) && !manualLadder;

  // Never let the screensaver cover an actual live match, and don't let idle
  // time banked before a match started immediately trigger it the instant
  // the match ends.
  useEffect(() => {
    if (liveChallenge) setIsIdle(false);
  }, [liveChallenge]);
  // ?screensaver=1 keeps the screensaver locked on for previewing.
  const previewParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const forceScreensaver = previewParams.get('screensaver') === '1';
  const previewPage = previewParams.has('page') ? Number(previewParams.get('page')) : undefined;

  // Monday 8 to 12 the cup is open: the wall follows that one document and,
  // when left alone, shows the sign-up sheet instead of the screensaver.
  const cupWindow = weekTournament(clock);
  const cupOpen = clock >= cupWindow.opensAt && clock < cupWindow.closesAt;
  useEffect(() => {
    if (!cupOpen) {
      setCup(null);
      setShowCupSignup(false);
      return;
    }
    poolService.ensureTournament(cupWindow).catch((error) => console.warn('Cup not created:', error));
    return poolService.subscribeToTournament(cupWindow.week, setCup);
  }, [cupOpen, cupWindow.week]);
  useEffect(() => {
    if (isIdle && cupOpen && !liveChallenge) {
      setShowCupSignup(true);
      // Hand the idle state over to the sign-up sheet, so the first tap on a
      // name signs someone up instead of just waking the screen.
      setIsIdle(false);
    }
  }, [isIdle, cupOpen, liveChallenge]);
  const showScreensaver = isIdle && !liveChallenge && !cupOpen;
  useEffect(() => {
    if (!showScreensaver && !forceScreensaver) return;
    poolService.getTournaments().then(setTournaments).catch((error) => console.warn('Cups not loaded:', error));
  }, [showScreensaver, forceScreensaver]);

  const handleCupJoin = async (playerId: string) => {
    setCup(await poolService.joinTournament(cupWindow.week, playerId));
  };

  const lastMatch = useMemo(() => matches[0] ?? null, [matches]);

  const handleAddPlayer = async (params: Parameters<typeof poolService.addPlayer>[0]) => {
    const newPlayer = await poolService.addPlayer(params);
    setPlayers((prev) => [...prev, newPlayer]);
    return newPlayer;
  };

  const pingRoom = async (challengerId: string, opponentId: string, challengeId: string, body: string) => {
    const room = players.filter((player) => player.id !== challengerId && player.id !== opponentId).map((p) => p.id);
    await notifyMany(room, {
      type: 'match_live',
      title: `${players.find((p) => p.id === challengerId)?.name.split(' ')[0] ?? 'Someone'} vs ${
        players.find((p) => p.id === opponentId)?.name.split(' ')[0] ?? 'someone'
      } — on the table now`,
      body,
      challengeId,
    }).catch((error) => console.warn('Live match ping not delivered:', error));
  };

  const handleStartMatch = async (challenger: Player, opponent: Player, stakes: ChallengeStakes) => {
    const challenge = await poolService.startInstantMatch({ challenger, opponent, stakes: withHeadToHead(stakes, challenger.id, opponent.id, matches) });
    setShowStartMatch(false);
    setAcceptedDuel(challenge);
    await pingRoom(challenger.id, opponent.id, challenge.id, 'Started from the kiosk. Calls are open for the next four minutes.');
  };

  const handleStartDoubles = async (teamA: [Player, Player], teamB: [Player, Player], stakes: ChallengeStakes) => {
    const challenge = await poolService.createDoublesChallenge({ teamA, teamB, stakes, live: true });
    setShowStartMatch(false);
    setAcceptedDuel(challenge);
    const four = [...teamA, ...teamB].map((player) => player.id);
    const names = (team: Player[]) => team.map((player) => player.name.split(' ')[0]).join(' and ');
    await notifyMany(players.map((player) => player.id).filter((id) => !four.includes(id)), {
      type: 'match_live',
      title: `${names(teamA)} vs ${names(teamB)}, on the table now`,
      body: 'Doubles, started from the kiosk. Calls are open for the next four minutes.',
      challengeId: challenge.id,
    }).catch((error) => console.warn('Live match ping not delivered:', error));
  };

  const handleStartExisting = async (challenge: Challenge) => {
    await poolService.startChallenge(challenge.id);
    setShowChallenges(false);
    setAcceptedDuel(challenge);
    await pingRoom(challenge.challengerId, challenge.opponentId, challenge.id, 'Started from the kiosk. Calls are open for the next four minutes.');
  };

  const handleDiceComplete = async (a: Player, b: Player) => {
    setShowDice(false);
    const bountyOnA = league.crown.holderId === a.id ? league.crown.bounty : 0;
    const bountyOnB = league.crown.holderId === b.id ? league.crown.bounty : 0;
    const stakesA = previewStakes(a, b, players, bountyOnB, bountyOnA);
    const stakesB = previewStakes(b, a, players, bountyOnA, bountyOnB);
    try {
      await handleStartMatch(a, b, {
        challengerElo: a.elo,
        opponentElo: b.elo,
        challengerRank: stakesA.currentRank,
        opponentRank: stakesB.currentRank,
        challengerWinDelta: stakesA.winDelta,
        opponentWinDelta: stakesB.winDelta,
        challengerIsUnderdog: stakesA.isUnderdog,
        crownBounty: bountyOnB,
      });
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Could not start that match. Try again.');
    }
  };

  const rankOf = (id: string, roster: Player[]) =>
    [...roster].sort((a, b) => b.elo - a.elo).findIndex((player) => player.id === id) + 1;

  const handleKioskLogResult = async (challenge: Challenge, winnerId: string, winnerBall?: 'solids' | 'stripes', lastPocket?: Pocket) => {
    if (isDoublesChallenge(challenge)) {
      // A doubles challenge settles as a doubles game: the side tapped stands for its pair.
      const playersBefore = players;
      const result = await poolService.logDoublesMatch(challenge.teamA, challenge.teamB, winnerId === challenge.challengerId ? 'A' : 'B', undefined, challenge.id);
      await poolService.resolveChallenge({ challengeId: challenge.id, matchId: result.match.id, winnerId });
      setPlayers(result.players);
      setPreviousPlayers(playersBefore);
      window.setTimeout(() => setPreviousPlayers(undefined), 3000);
      return;
    }
    const before = { a: rankOf(challenge.challengerId, players), b: rankOf(challenge.opponentId, players) };
    const playersBefore = players;
    const result = await poolService.logMatch({
      playerAId: challenge.challengerId,
      playerBId: challenge.opponentId,
      winnerId,
      modifiers: { eightOnBreak: false, scratchOnEight: false, tableRun: false },
      challengeId: challenge.id,
      winnerBall,
      lastPocket,
    });
    await poolService.resolveChallenge({ challengeId: challenge.id, matchId: result.match.id, winnerId });
    void announceJackpot(jackpotTakers(challenges, matches, challenge.id, result.match), result.players).catch((error) =>
      console.warn('Jackpot not announced:', error)
    );
    // matches/challenges arrive live through the kiosk's own subscriptions —
    // that's what flips `liveChallenge` to null and returns the screen to the
    // ladder — but there is no live players subscription anywhere in this
    // app, so the roster has to be patched by hand or it stays stale until
    // the tab is refreshed.
    setPlayers(result.players);
    setPreviousPlayers(playersBefore);
    window.setTimeout(() => setPreviousPlayers(undefined), 3000);

    const after = { a: rankOf(challenge.challengerId, result.players), b: rankOf(challenge.opponentId, result.players) };
    const changes: Record<string, 'reordered'> = {};
    if (before.a !== after.a) changes[challenge.challengerId] = 'reordered';
    if (before.b !== after.b) changes[challenge.opponentId] = 'reordered';
    setKioskLeaderboardChanges(changes);
    window.setTimeout(() => setKioskLeaderboardChanges({}), 3000);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await hardRefresh();
  };

  if (isLoading) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-bg p-6 text-center select-none">
        <div className="grid justify-items-center gap-5">
          <span className="anim-pop [&>span]:animate-spin [&>span]:[animation-duration:1.4s]">
            <Ball n={8} size={88} />
          </span>
          <p className="anim-fade text-xs font-extrabold uppercase tracking-[0.14em] text-white/55">Racking up</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg p-6">
        <div className="grid w-full max-w-md justify-items-center gap-3 rounded-2xl bg-card p-6 text-center">
          <Ball n={8} size={64} />
          <h1 className="text-2xl">Can't reach the league</h1>
          <p className="text-sm text-white/70">The kiosk loaded, but the database did not answer. It will try again on its own shortly.</p>
          <pre className="w-full overflow-x-auto rounded-xl bg-surface p-3 text-left text-[11px] tabular-nums text-white/70">{loadError}</pre>
          <button type="button" onClick={() => void hardRefresh()} className="press h-12 w-full rounded-full bg-white text-[13px] font-extrabold uppercase tracking-[0.06em] text-bg">
            Try again now
          </button>
        </div>
      </div>
    );
  }

  if (forceScreensaver) {
    return (
      <KioskScreensaver
        players={players}
        matches={matches}
        seasonMatches={seasonMatches}
        season={currentSeason}
        tournaments={tournaments}
        now={clock}
        subscribeToChat={poolService.subscribeToLobby}
        startPage={previewPage}
        onDismiss={() => setIsIdle(false)}
      />
    );
  }

  if (showScreensaver) {
    return (
      <KioskScreensaver
        players={players}
        matches={matches}
        seasonMatches={seasonMatches}
        season={currentSeason}
        tournaments={tournaments}
        now={clock}
        subscribeToChat={poolService.subscribeToLobby}
        onDismiss={() => setIsIdle(false)}
      />
    );
  }

  if (showingLive && liveChallenge) {
    return (
      <KioskLiveMatch
        challenge={liveChallenge}
        players={players}
        onSubscribeChat={poolService.subscribeToChatMessages}
        onLogResult={(winnerId, winnerBall, lastPocket) => handleKioskLogResult(liveChallenge, winnerId, winnerBall, lastPocket)}
        onClose={() => setManualLadder(true)}
      />
    );
  }

  return (
    <div className="flex min-h-screen justify-center bg-bg text-white">
      <div className="relative flex min-h-screen w-full flex-col bg-bg">
        <header className="sticky top-0 z-40 w-full bg-bg px-4 pb-3 pt-[calc(var(--safe-top)+0.9rem)]">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="min-w-0 truncate font-display text-[32px] font-extrabold uppercase leading-none tracking-[-0.02em] text-white">
                Office 8-Ball
              </h1>
              <p className="mt-1 truncate text-xs font-semibold text-white/55">
                {new Date(clock).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}
                {' · '}
                {new Date(clock).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
              </p>
            </div>
            <div className="flex flex-none items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowDice(true)}
                aria-label="Random match"
                title="Random match"
                className="press flex h-11 w-11 flex-none items-center justify-center rounded-full bg-surface-alt text-white transition-colors hover:bg-[#2C2C2C]"
              >
                <Dices className="h-5 w-5" strokeWidth={2.25} />
              </button>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={isRefreshing}
                aria-label="Refresh"
                title="Refresh"
                className="press flex h-11 w-11 flex-none items-center justify-center rounded-full bg-surface-alt text-white transition-colors hover:bg-[#2C2C2C]"
              >
                <RotateCw className={`h-5 w-5 ${isRefreshing ? 'animate-spin' : ''}`} strokeWidth={2.25} />
              </button>
            </div>
          </div>
        </header>

        {/*
          Portrait: everything stacks in one column, top to bottom. Landscape
          (the tablet mounted on its side, wide and short instead of tall and
          narrow): the action stack becomes a fixed sidebar and the ladder
          takes the rest of the width instead of stretching thin and empty.
        */}
        <main className="flex-1 overflow-x-hidden px-3 pt-1 pb-[calc(var(--safe-bottom)+1rem)] landscape:flex landscape:items-start landscape:gap-4">
          <div className="landscape:flex landscape:w-[320px] landscape:flex-none landscape:flex-col landscape:overflow-y-auto">
            {liveChallenge && (
              <button
                type="button"
                onClick={() => setManualLadder(false)}
                className="press mb-3 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-live text-[13px] font-extrabold uppercase tracking-[0.06em] text-white"
              >
                <span className="live-dot h-[9px] w-[9px]" />
                On the table now — tap to watch
              </button>
            )}

            {cupOpen && (
              <button
                type="button"
                onClick={() => setShowCupSignup(true)}
                className="press mb-3 flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full bg-felt text-sm font-extrabold uppercase tracking-[0.06em] text-white"
              >
                <Trophy className="h-5 w-5" strokeWidth={2.25} />
                Cup sign-up
                <span className="font-semibold">{cup?.entrants.length ?? 0} in, closes {new Date(cupWindow.closesAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowStartMatch(true)}
              className="press mb-3 flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full bg-live text-sm font-extrabold uppercase tracking-[0.06em] text-white"
            >
              <span className="live-dot h-[9px] w-[9px]" />
              Start a game
            </button>

            {activeChallenges.length > 0 && (
              <div className="mb-3">
                <ActiveChallengeTeaser challenge={activeChallenges[0]} players={players} onOpen={() => setShowChallenges(true)} />
              </div>
            )}

            {/* Grouped into the sidebar in landscape; the portrait copy below (after the ladder) is the one that shows there. */}
            {lastMatch && <div className="hidden landscape:block"><KioskLastMatch match={lastMatch} players={players} /></div>}
          </div>

          <div className="landscape:min-w-0 landscape:flex-1">
            <LeaderboardView
              players={players}
              matches={seasonMatches}
              league={league}
              season={currentSeason}
              currentPlayer={null}
              now={clock}
              leaderboardChanges={kioskLeaderboardChanges}
              previousPlayers={previousPlayers}
              onSelectPlayer={() => undefined}
              onChallenge={() => setShowStartMatch(true)}
              onAddPlayer={() => setShowAddPlayer(true)}
              formDotsLimit={2}
              hideCrown
              hideTitles
            />
          </div>

          {/* Portrait-only copy — see the landscape:hidden one above, grouped into the sidebar there. */}
          {lastMatch && <div className="landscape:hidden"><KioskLastMatch match={lastMatch} players={players} /></div>}
        </main>

        <button
          type="button"
          onClick={() => setShowJoinQr(true)}
          className="press fixed bottom-5 right-4 z-30 flex h-14 items-center gap-2.5 rounded-full bg-surface-alt py-1.5 pl-4 pr-1.5 text-white shadow-lg"
        >
          <span className="text-xs font-extrabold uppercase tracking-[0.08em]">Want to join?</span>
          <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-white/15">
            <QrCode className="h-5 w-5" strokeWidth={2.25} />
          </span>
        </button>

        {showStartMatch && (
          <KioskStartMatchSheet
            players={players}
            crown={league.crown}
            matches={seasonMatches}
            onStart={handleStartMatch}
            onStartDoubles={handleStartDoubles}
            onClose={() => setShowStartMatch(false)}
          />
        )}

        {showChallenges && (
          <KioskChallengesSheet
            challenges={activeChallenges}
            players={players}
            onStart={handleStartExisting}
            onClose={() => setShowChallenges(false)}
          />
        )}

        {showAddPlayer && <AddPlayerModal onAdd={handleAddPlayer} onClose={() => setShowAddPlayer(false)} />}

        {showJoinQr && <KioskJoinQr onClose={() => setShowJoinQr(false)} />}

        {showDice && (
          <KioskDiceModal players={players} onComplete={handleDiceComplete} onClose={() => setShowDice(false)} />
        )}

        {showCupSignup && cupOpen && (
          <KioskCupSignup cup={cup} players={players} onJoin={handleCupJoin} onClose={() => setShowCupSignup(false)} />
        )}

        {acceptedDuel && (
          <DuelAcceptedOverlay challenge={acceptedDuel} players={players} onComplete={() => setAcceptedDuel(null)} />
        )}
      </div>
    </div>
  );
}
