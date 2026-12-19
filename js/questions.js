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
