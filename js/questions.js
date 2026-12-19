// MuNo - question bank and Islamic challenges (owner: Member 3)
// Load with a normal tag: <script src="js/questions.js"></script>
// Every function returns { success, data, error } as agreed by the team.

const CHALLENGE_TYPES = ["ILM", "AMANAH", "TABAYYUN", "TAKAFUL"];

let questionBank = null;        // filled once by loadQuestions()
const usedQuestionIds = new Set(); // so questions do not repeat too soon

// Reads data/islamic-questions.json once and remembers it.
async function loadQuestions() {
  if (questionBank) return { success: true, data: questionBank, error: null };
  try {
    const response = await fetch("data/islamic-questions.json");
    if (!response.ok) throw new Error("HTTP " + response.status);
    questionBank = await response.json();
    return { success: true, data: questionBank, error: null };
  } catch (err) {
    return { success: false, data: null, error: "Could not load questions: " + err.message };
  }
}

// Picks a random question of one type. Repeats only after all were used.
async function getRandomQuestion(challengeType) {
  if (!CHALLENGE_TYPES.includes(challengeType)) {
    return { success: false, data: null, error: "Unknown challenge type" };
  }
  const loaded = await loadQuestions();
  if (!loaded.success) return loaded;

  const sameType = questionBank.filter((q) => q.type === challengeType);
  if (sameType.length === 0) {
    return { success: false, data: null, error: "No questions for this challenge type" };
  }
  let unused = sameType.filter((q) => !usedQuestionIds.has(q.id));
  if (unused.length === 0) {
    sameType.forEach((q) => usedQuestionIds.delete(q.id));
    unused = sameType;
  }
  const question = unused[Math.floor(Math.random() * unused.length)];
  usedQuestionIds.add(question.id);
  return { success: true, data: question, error: null };
}

// Finds one question. The database only stores questionId, so every
// player's browser uses this to look up the text and options.
async function getQuestionById(questionId) {
  const loaded = await loadQuestions();
  if (!loaded.success) return loaded;
  const question = questionBank.find((q) => q.id === questionId);
  if (!question) return { success: false, data: null, error: "Question not found" };
  return { success: true, data: question, error: null };
}

// answer is the option's index (0, 1, 2...). null means time ran out = wrong.
function isAnswerCorrect(question, answer) {
  return answer === question.correctAnswer;
}

// ---------- Challenges (these need js/firebase.js and js/game.js) ----------
//
// How a challenge runs:
//   pending  -> answered (or expired when time runs out) -> completed
// "completed" means the penalty is saved and the game can continue.
// While isChallengeActive(gameState) is true, nobody should play or draw.

const CHALLENGE_SECONDS = 15;
const PENALTY_CARDS = 2;
const ANSWER_GRACE_MS = 700; // allows for a slow connection on the last second

function isChallengeActive(gameState) {
  return Boolean(gameState.currentChallenge) && gameState.currentChallenge.status !== "completed";
}

// Seconds left for the on-screen timer, from 15 down to 0.
function getSecondsLeft(challenge) {
  const endsAt = challenge.startedAt + challenge.timeLimit * 1000;
  return Math.min(challenge.timeLimit, Math.max(0, Math.ceil((endsAt - serverNow()) / 1000)));
}

// Who must answer. TAKAFUL is cooperative, so both players answer.
// In every other challenge only the target answers.
function getAnswerers(challenge) {
  return challenge.type === "TAKAFUL"
    ? [challenge.challengerId, challenge.targetPlayerId]
    : [challenge.targetPlayerId];
}

function challengeRef() {
  return db.ref("muno/rooms/" + currentRoomCode + "/gameState/currentChallenge");
}

// Starts a challenge. playMyCard in js/multiplayer.js calls this for you.
// Pass the move that played the card as updates and
// handChanges (same as updateGameState), so both are saved together.
// data = { challengeId }
async function createChallenge(challengeType, challengerId, targetPlayerId, updates = {}, handChanges = {}) {
  if (!currentRoomCode) return failResult("Room not found");
  const roomCode = currentRoomCode;
  const current = await getGameState(roomCode);
  if (!current.success) return current;
  const game = current.data;
  if (game.status !== "playing") return failResult("The game is not running");
  if (isChallengeActive(game)) return failResult("Another challenge is still running");
  if (challengerId === targetPlayerId) return failResult("You must choose an opponent");
  if (!game.players.some((p) => p.id === challengerId)) return failResult("Player not found");
  const target = game.players.find((p) => p.id === targetPlayerId);
  if (!target) return failResult("Player not found");
  // With nobody else online, an offline player may still be challenged. They
  // run out of time. Otherwise the challenger could be left unable to move.
  const someoneOnline = game.players.some((p) => p.id !== challengerId && p.isConnected);
  if (!target.isConnected && someoneOnline) return failResult("That player is offline");

  const picked = await getRandomQuestion(challengeType);
  if (!picked.success) return picked;

  const challengeId = db.ref().push().key;
  const saved = await updateGameState(roomCode, {
    ...updates,
    currentChallenge: {
      id: challengeId,
      type: challengeType,
      challengerId: challengerId,
      targetPlayerId: targetPlayerId,
      questionId: picked.data.id,
      status: "pending",
      timeLimit: CHALLENGE_SECONDS,
      startedAt: firebase.database.ServerValue.TIMESTAMP,
      answer: null,
      isCorrect: null
    }
  }, handChanges);
  return saved.success ? okResult({ challengeId: challengeId }) : saved;
}

// Reads the running challenge and its question.
async function loadChallenge(challengeId) {
  if (!currentRoomCode) return failResult("Room not found");
  const challenge = (await challengeRef().get()).val();
  if (!challenge || challenge.id !== challengeId) return failResult("Challenge has expired");
  const found = await getQuestionById(challenge.questionId);
  if (!found.success) return found;
  return okResult({ challenge: challenge, question: found.data });
}

// Checks one answer without saving anything. data = { isCorrect }
async function checkChallengeAnswer(challengeId, answer) {
  try {
    const loaded = await loadChallenge(challengeId);
    if (!loaded.success) return loaded;
    return okResult({ isCorrect: isAnswerCorrect(loaded.data.question, answer) });
  } catch (err) {
    return failResult(err);
  }
}

// Saves an answer (the option's index). When everyone needed has answered,
// it also applies the penalty and completes the challenge.
// data = { waitingForPartner } - the result itself arrives through onResult.
async function submitChallengeAnswer(challengeId, playerId, answer) {
  try {
    const loaded = await loadChallenge(challengeId);
    if (!loaded.success) return loaded;
    const question = loaded.data.question;
    if (!getAnswerers(loaded.data.challenge).includes(playerId)) {
      return failResult("This challenge is not for you");
    }
    if (!Number.isInteger(answer) || !question.options[answer]) return failResult("Please choose an answer");

    let problem = null;
    let alreadySaved = false; // true if a dropped connection sent it twice
    // A transaction makes sure each player's first answer is the one that counts.
    const result = await challengeRef().transaction((challenge) => {
      problem = null;
      alreadySaved = false;
      if (!challenge) return challenge; // not downloaded yet, Firebase will retry
      const endsAt = challenge.startedAt + challenge.timeLimit * 1000 + ANSWER_GRACE_MS;
      const answers = challenge.answers || {};
      if (challenge.id === challengeId && answers[playerId] === answer) {
        alreadySaved = true;
        return undefined;
      }
      if (challenge.id !== challengeId || serverNow() > endsAt) problem = "Challenge has expired";
      else if (answers[playerId] !== undefined) problem = "You have already answered";
      else if (challenge.status !== "pending") problem = "Challenge has expired";
      if (problem) return undefined; // cancel

      answers[playerId] = answer;
      challenge.answers = answers;
      const answerers = getAnswerers(challenge);
      if (answerers.every((id) => answers[id] !== undefined)) {
        challenge.status = "answered";
        challenge.answer = answers[challenge.targetPlayerId];
        challenge.isCorrect = answerers.every((id) => isAnswerCorrect(question, answers[id]));
      }
      return challenge;
    }, undefined, false);

    if (problem) return failResult(problem);
    const challenge = alreadySaved ? (await challengeRef().get()).val() : result.snapshot.val();
    if (!challenge) return failResult("Challenge has expired");
    if (challenge.status === "pending") return okResult({ waitingForPartner: true });
    const finished = await finishChallenge(challengeId);
    return finished.success ? okResult({ waitingForPartner: false }) : finished;
  } catch (err) {
    return failResult(err);
  }
}

const finishing = {}; // stops this tab from finishing one challenge twice

// Applies the penalty and completes the challenge. This happens by itself
// after the last answer or when time runs out, so pages need not call it.
function finishChallenge(challengeId) {
  if (!finishing[challengeId]) {
    finishing[challengeId] = tryFinishChallenge(challengeId)
      .catch((err) => failResult(err))
      .finally(() => { delete finishing[challengeId]; });
  }
  return finishing[challengeId];
}

async function tryFinishChallenge(challengeId) {
  if (!currentRoomCode) return failResult("Room not found");
  const roomCode = currentRoomCode;

  // Out of time? Mark it as expired, which counts as a wrong answer.
  await challengeRef().transaction((challenge) => {
    if (!challenge) return challenge;
    const endsAt = challenge.startedAt + challenge.timeLimit * 1000 + ANSWER_GRACE_MS;
    if (challenge.id !== challengeId || challenge.status !== "pending" || serverNow() < endsAt) return undefined;
    challenge.status = "expired";
    challenge.timedOut = true;
    challenge.isCorrect = false;
    return challenge;
  }, undefined, false);

  const current = await getGameState(roomCode);
  if (!current.success) return current;
  const game = current.data;
  const challenge = game.currentChallenge;
  if (!challenge || challenge.id !== challengeId) return failResult("Challenge has expired");
  if (challenge.status === "pending") return failResult("Still waiting for an answer");
  if (challenge.status === "completed") return okResult({ isCorrect: challenge.isCorrect });

  // These are exact values, not "+2". If two browsers save at the same
  // moment they save the same thing, so the penalty is never doubled.
  const roomPath = "rooms/" + roomCode + "/";
  const changes = {};
  let penalty = [];
  const target = game.players.find((p) => p.id === challenge.targetPlayerId);
  if (!challenge.isCorrect && target) {
    let drawPile = game.drawPile;
    if (drawPile.length < PENALTY_CARDS && game.discardPile.length > 1) {
      // Nearly empty: put the played cards, except the top one, underneath.
      drawPile = drawPile.concat(game.discardPile.slice(0, -1));
      changes[roomPath + "gameState/discardPile"] = game.discardPile.slice(-1);
    }
    penalty = drawPile.slice(0, PENALTY_CARDS);
    changes[roomPath + "gameState/drawPile"] = drawPile.slice(PENALTY_CARDS);
    changes[roomPath + "players/" + target.id + "/cardCount"] = target.cardCount + penalty.length;
    changes[roomPath + "players/" + target.id + "/hasCalledMuNo"] = false;
    penalty.forEach((card) => {
      changes["privateHands/" + roomCode + "/" + target.id + "/cards/" + card.id] = card;
    });
  }
  // Member 2's rules keep the turn on the challenger until the challenge ends.
  changes[roomPath + "gameState/currentPlayerIndex"] = getNextPlayerIndex(game, 1);
  changes[roomPath + "gameState/moveNumber"] = game.moveNumber + 1;
  changes[roomPath + "gameState/lastAction"] = {
    type: "challengeResult",
    targetPlayerId: challenge.targetPlayerId,
    challengeType: challenge.type,
    isCorrect: challenge.isCorrect,
    cardsGiven: penalty.length,
    at: serverNow()
  };
  changes[roomPath + "gameState/currentChallenge/status"] = "completed";
  changes[roomPath + "gameState/currentChallenge/penaltyCards"] = penalty.length;
  changes[roomPath + "gameState/updatedAt"] = firebase.database.ServerValue.TIMESTAMP;
  try {
    await db.ref("muno").update(changes);
  } catch (err) {
    // Refused because another browser finished it first? Then all is well.
    const now = (await challengeRef().get()).val();
    if (!now || now.id !== challengeId || now.status !== "completed") return failResult(err);
  }
  return okResult({ isCorrect: challenge.isCorrect });
}

// Started by createRoom and joinRoom. Every browser in the room watches the
// timer. The target's browser acts first. The others wait a little longer and
// only step in if the target has gone offline.
function watchChallenges(roomCode, myId) {
  const ref = db.ref("muno/rooms/" + roomCode + "/gameState/currentChallenge");
  let timer = null;
  const onChange = (snapshot) => {
    clearTimeout(timer);
    const challenge = snapshot.val();
    if (!challenge) return;
    usedQuestionIds.add(challenge.questionId); // avoid questions others have used
    if (challenge.status === "completed") return;
    const backupDelay = challenge.targetPlayerId === myId ? 0 : 2000 + Math.random() * 1000;
    const endsAt = challenge.startedAt + challenge.timeLimit * 1000 + ANSWER_GRACE_MS;
    const wait = challenge.status === "pending" ? Math.max(0, endsAt - serverNow()) + 50 : 0;
    const finish = async () => {
      const result = await finishChallenge(challenge.id);
      if (!result.success && currentRoomCode === roomCode) timer = setTimeout(finish, 2000);
    };
    timer = setTimeout(finish, wait + backupDelay);
  };
  ref.on("value", onChange, () => {});
  return () => {
    clearTimeout(timer);
    ref.off("value", onChange);
  };
}

// For the game page. Each callback runs once per challenge.
//   onChallenge({ id, type, challengerId, targetPlayerId, question, options,
//                 canAnswer, timeLimit, startedAt })
//   onResult({ id, type, challengerId, targetPlayerId, question, isCorrect,
//              timedOut, correctAnswer, explanation, reference, penaltyCards })
// data = a function that stops listening.
async function subscribeToChallenges(roomCode, onChallenge, onResult) {
  try {
    const myId = await signIn();
    const loaded = await loadQuestions();
    if (!loaded.success) return loaded;
    const ref = db.ref("muno/rooms/" + cleanRoomCode(roomCode) + "/gameState/currentChallenge");
    let shownId = null;
    let resultId = null;
    const onChange = (snapshot) => {
      const challenge = snapshot.val();
      if (!challenge) return;
      const question = questionBank.find((q) => q.id === challenge.questionId);
      if (!question) return;
      const info = {
        id: challenge.id,
        type: challenge.type,
        challengerId: challenge.challengerId,
        targetPlayerId: challenge.targetPlayerId,
        question: question.question
      };
      if (challenge.status === "pending" && shownId !== challenge.id) {
        shownId = challenge.id;
        const alreadyAnswered = (challenge.answers || {})[myId] !== undefined;
        onChallenge({
          ...info,
          options: question.options,
          canAnswer: getAnswerers(challenge).includes(myId) && !alreadyAnswered,
          timeLimit: challenge.timeLimit,
          startedAt: challenge.startedAt
        });
      }
      // An old result is not shown again after a refresh.
      if (challenge.status === "completed" && shownId === challenge.id && resultId !== challenge.id) {
        resultId = challenge.id;
        onResult({
          ...info,
          isCorrect: challenge.isCorrect,
          timedOut: Boolean(challenge.timedOut),
          correctAnswer: question.options[question.correctAnswer],
          explanation: question.explanation,
          reference: question.reference,
          penaltyCards: challenge.penaltyCards || 0
        });
      }
    };
    ref.on("value", onChange, (err) => console.error("MuNo challenge sync stopped:", err.message));
    return okResult(() => ref.off("value", onChange));
  } catch (err) {
    return failResult(err);
  }
}
