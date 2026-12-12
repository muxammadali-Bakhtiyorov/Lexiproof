import React, { useState, useEffect, useMemo } from 'react';

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        themeParams?: {
          bg_color?: string;
          text_color?: string;
          hint_color?: string;
          button_color?: string;
          button_text_color?: string;
          secondary_bg_color?: string;
        };
        ready?: () => void;
        expand?: () => void;
        close?: () => void;
        isVersionAtLeast?: (v: string) => boolean;
        setHeaderColor?: (c: string) => void;
        setBackgroundColor?: (c: string) => void;
        onEvent?: (event: string, cb: () => void) => void;
        offEvent?: (event: string, cb: () => void) => void;
        HapticFeedback?: {
          impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
          notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
        };
      };
    };
  }
}

// WCAG 4.5:1 contrast-safe Telegram theme adaptation
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (a: number[]) => '#' + a.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a: string, b: string, t: number) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
const lum = (h: string) =>
  rgb(h)
    .map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const cr = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const extreme = (bgs: string[]) =>
  ['#000000', '#FFFFFF'].sort(
    (a, b) => Math.min(...bgs.map((g) => cr(b, g))) - Math.min(...bgs.map((g) => cr(a, g)))
  )[0];

function legible(c: string, bgs: string[]) {
  const end = extreme(bgs);
  for (let t = 0; t <= 1; t += 0.05) {
    const x = mix(c, end, t);
    if (bgs.every((g) => cr(x, g) >= 4.5)) return x;
  }
  return end;
}

function applyTelegramTheme() {
  const tg = window.Telegram?.WebApp;
  const p = tg?.themeParams;
  if (!p?.bg_color || !p.bg_color.startsWith('#')) return;
  const ground = p.bg_color;
  let recess = p.secondary_bg_color && p.secondary_bg_color.startsWith('#') ? p.secondary_bg_color : ground;
  if (cr(ground, recess) < 1.04) recess = mix(ground, extreme([ground]), 0.06);
  const bgs = [ground, recess];
  const ink = legible(p.text_color || extreme(bgs), bgs);
  const accent = legible(p.button_color || '#1F5C46', bgs);
  let on = p.button_text_color || '#FFFFFF';
  if (cr(on, accent) < 4.5) on = extreme([accent]);
  const vars: Record<string, string> = {
    ground,
    recess,
    ink,
    muted: legible(p.hint_color || ink, bgs),
    accent,
    'on-accent': on,
  };
  for (const k in vars) document.documentElement.style.setProperty('--' + k, vars[k]);
  if (tg?.isVersionAtLeast?.('6.1')) {
    tg.setHeaderColor?.('bg_color');
    tg.setBackgroundColor?.(ground);
  }
}

function renderAnnotatedEssay(text: string, markers: string[]) {
  if (!text) return null;
  if (!markers.length) return <>{text}</>;

  // Highlight the first occurrence of each marked phrase in order
  const parts: Array<string | { phrase: string; idx: number }> = [text];
  markers.forEach((phrase, mIdx) => {
    if (!phrase) return;
    for (let i = 0; i < parts.length; i++) {
      const chunk = parts[i];
      if (typeof chunk !== 'string') continue;
      const pos = chunk.toLowerCase().indexOf(phrase.toLowerCase());
      if (pos !== -1) {
        const before = chunk.slice(0, pos);
        const match = chunk.slice(pos, pos + phrase.length);
        const after = chunk.slice(pos + phrase.length);
        const replacement: Array<string | { phrase: string; idx: number }> = [];
        if (before) replacement.push(before);
        replacement.push({ phrase: match, idx: mIdx + 1 });
        if (after) replacement.push(after);
        parts.splice(i, 1, ...replacement);
        break;
      }
    }
  });

  return (
    <>
      {parts.map((part, i) =>
        typeof part === 'string' ? (
          <React.Fragment key={i}>{part}</React.Fragment>
        ) : (
          <React.Fragment key={i}>
            <mark>{part.phrase}</mark>
            <sup>{part.idx}</sup>
          </React.Fragment>
        )
      )}
    </>
  );
}

const wordCount = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

export default function App() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [role, setRole] = useState<'student' | 'tutor'>('student');
  const [activeTab, setActiveTab] = useState<'cards' | 'writing' | 'progress' | 'tutor_roster'>('cards');
  const [isRealTelegram, setIsRealTelegram] = useState(false);

  // Student data states
  const [assignments, setAssignments] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [flashcards, setFlashcards] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({
    overallScore: 85,
    targetScore: 90,
    completedCount: 1,
    flashcardCount: 6,
    rubric: {
      thesis_argumentation: 86,
      coherence_cohesion: 79,
      lexical_depth: 89,
      grammar_accuracy: 85,
    },
    feedbackSummary: '',
  });

  // Flashcard study session states
  const [filter, setFilter] = useState<'all' | 'Vocabulary' | 'Structure'>('all');
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [undoStack, setUndoStack] = useState<Array<{ queueIds: string[]; cardId: string; prevMastery: number }>>([]);

  // Writing Defense & Inline Essay Submission states
  const [defenseAnswers, setDefenseAnswers] = useState<string[]>(['', '', '']);
  const [defenseStatus, setDefenseStatus] = useState('Write at least 8 words for each answer.');
  const [savingDefense, setSavingDefense] = useState(false);
  const [showEssayComposer, setShowEssayComposer] = useState(false);
  const [newEssayText, setNewEssayText] = useState('');
  const [submittingEssay, setSubmittingEssay] = useState(false);
  const [essayError, setEssayError] = useState('');

  // Tutor / Instructor states
  const [students, setStudents] = useState<any[]>([]);
  const [inviteLink, setInviteLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [classStats, setClassStats] = useState<any>({ avgScore: 85, totalSubmissions: 0, totalAssignments: 0 });
  const [newTitle, setNewTitle] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newType, setNewType] = useState('essay_prompt');
  const [newMode, setNewMode] = useState('both');
  const [creatingAssignment, setCreatingAssignment] = useState(false);
  const [assignmentNotice, setAssignmentNotice] = useState('');

  // Preview role switcher (used only when opened outside Telegram)
  const [devTelegramId, setDevTelegramId] = useState(12345678);

  const haptic = (kind: 'flip' | 'again' | 'good' | 'mastered') => {
    const tg = window.Telegram?.WebApp;
    if (!tg?.isVersionAtLeast?.('6.1')) return;
    const h = tg.HapticFeedback;
    if (kind === 'flip') h?.impactOccurred('light');
    else if (kind === 'again') h?.impactOccurred('medium');
    else h?.notificationOccurred('success');
  };

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    tg?.ready?.();
    tg?.expand?.();
    applyTelegramTheme();
    tg?.onEvent?.('themeChanged', applyTelegramTheme);
    setIsRealTelegram(Boolean(tg?.initData));

    fetchUserData(devTelegramId);

    return () => {
      tg?.offEvent?.('themeChanged', applyTelegramTheme);
    };
  }, [devTelegramId]);

  const buildDeckQueue = (cards: any[], activeFilter: string, includeMastered = false) => {
    const matching = cards.filter((c) => {
      if (activeFilter === 'all') return true;
      const cat = c.category || (c.pos_or_grammar_tag?.toLowerCase().includes('structure') ? 'Structure' : 'Vocabulary');
      return cat === activeFilter;
    });
    const due = includeMastered
      ? matching
      : matching.filter((c) => (c.mastery_level || 0) < 5);
    setQueueIds(due.map((c) => c.id));
    setSessionTotal(matching.length);
    setIsFlipped(false);
    setUndoStack([]);
  };

  const fetchUserData = async (telegramId: number) => {
    setLoading(true);
    try {
      const initData =
        window.Telegram?.WebApp?.initData ||
        `user=${encodeURIComponent(
          JSON.stringify({
            id: telegramId,
            first_name: telegramId === 12345678 ? 'Alex Miller' : 'Dr. Elena Vance',
            username: telegramId === 12345678 ? 'alex_miller' : 'prof_elena',
          })
        )}`;

      const authRes = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData }),
      });
      const authData = await authRes.json();

      if (authData.success && authData.user) {
        setUser(authData.user);
        const resolvedRole: 'student' | 'tutor' = authData.user.role === 'tutor' ? 'tutor' : 'student';
        setRole(resolvedRole);
        setActiveTab((prev) => {
          if (resolvedRole === 'tutor' && prev === 'cards') return 'tutor_roster';
          if (resolvedRole === 'student' && prev === 'tutor_roster') return 'cards';
          return prev;
        });

        const dataRes = await fetch(`/api/miniapp/data?telegram_id=${authData.user.telegram_id}`);
        const appData = await dataRes.json();

        if (appData.role === 'student') {
          setAssignments(appData.assignments || []);
          setSubmissions(appData.submissions || []);
          const fetchedCards = appData.flashcards || [];
          setFlashcards(fetchedCards);
          if (appData.stats) setStats(appData.stats);
          buildDeckQueue(fetchedCards, filter, false);

          const latestEssaySub = (appData.submissions || []).find((s: any) => s.essay_text);
          if (latestEssaySub?.defense_answers?.length) {
            setDefenseAnswers([
              latestEssaySub.defense_answers[0] || '',
              latestEssaySub.defense_answers[1] || '',
              latestEssaySub.defense_answers[2] || '',
            ]);
          }
        } else if (appData.role === 'tutor') {
          setStudents(appData.students || []);
          setAssignments(appData.assignments || []);
          setSubmissions(appData.submissions || []);
          setInviteLink(appData.inviteLink || '');
          if (appData.classStats) setClassStats(appData.classStats);
        }
      }
    } catch (err) {
      console.error('Failed to load workspace:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleFilterChange = (nextFilter: 'all' | 'Vocabulary' | 'Structure') => {
    setFilter(nextFilter);
    buildDeckQueue(flashcards, nextFilter, false);
  };

  const currentCard = useMemo(
    () => flashcards.find((c) => c.id === queueIds[0]) || null,
    [flashcards, queueIds]
  );

  const handleRateCard = async (action: 'again' | 'good' | 'mastered') => {
    if (!currentCard || !isFlipped) return;
    haptic(action);
    const prevQueue = [...queueIds];
    const prevMastery = currentCard.mastery_level || 0;

    setUndoStack((s) => [...s, { queueIds: prevQueue, cardId: currentCard.id, prevMastery }]);

    const rest = prevQueue.slice(1);
    if (action === 'again') rest.push(currentCard.id);

    setIsFlipped(false);
    setQueueIds(rest);

    setFlashcards((prev) =>
      prev.map((c) => {
        if (c.id !== currentCard.id) return c;
        let nextM = prevMastery;
        if (action === 'again') nextM = Math.max(0, prevMastery - 1);
        if (action === 'good') nextM = Math.min(4, prevMastery + 1);
        if (action === 'mastered') nextM = 5;
        return { ...c, mastery_level: nextM };
      })
    );

    try {
      await fetch('/api/miniapp/flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ flashcard_id: currentCard.id, action }),
      });
    } catch (e) {
      console.error('Error rating flashcard:', e);
    }
  };

  const handleUndo = async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((s) => s.slice(0, -1));
    setQueueIds(last.queueIds);
    setIsFlipped(false);
    setFlashcards((prev) =>
      prev.map((c) => (c.id === last.cardId ? { ...c, mastery_level: last.prevMastery } : c))
    );
    try {
      await fetch('/api/miniapp/flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ flashcard_id: last.cardId, action: 'restore', explicit_level: last.prevMastery }),
      });
    } catch (e) {
      console.error('Error undoing rating:', e);
    }
  };

  // Keyboard shortcuts 1/2/3 on Cards view
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (role !== 'student' || activeTab !== 'cards') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;
      const map: Record<string, 'again' | 'good' | 'mastered'> = { '1': 'again', '2': 'good', '3': 'mastered' };
      if (map[e.key] && isFlipped) handleRateCard(map[e.key]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [role, activeTab, isFlipped, currentCard, queueIds]);

  const latestEssaySub = useMemo(
    () => submissions.find((s) => s.essay_text) || null,
    [submissions]
  );

  const activeDefenseQuestions: Array<{ marked_phrase?: string; question: string }> =
    latestEssaySub?.ai_evaluation?.defense_questions || [
      { marked_phrase: 'Admittedly', question: 'Why open this sentence with “Admittedly”? What does it prepare the reader for?' },
      { marked_phrase: 'tend to attract', question: 'Why “tend to attract” rather than “attract”?' },
      { marked_phrase: 'This', question: 'What exactly does “This” refer to? Rewrite it if a reader could be unsure.' },
    ];

  const handleSaveDefense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!latestEssaySub) {
      setDefenseStatus('Submit an essay first to unlock defense evaluation.');
      return;
    }
    setSavingDefense(true);
    setDefenseStatus('Evaluating your written defense...');
    try {
      const res = await fetch('/api/miniapp/defense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submission_id: latestEssaySub.id,
          essay_text: latestEssaySub.essay_text,
          questions: activeDefenseQuestions.map((q) => q.question),
          answers: defenseAnswers,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setDefenseStatus(data.error || 'Saved locally, but AI verification could not run.');
      } else {
        haptic('good');
        setDefenseStatus(
          `Verified (${Math.round(data.defenseEval.ownership_score)}% ownership): ${data.defenseEval.feedback}`
        );
        fetchUserData(user.telegram_id);
      }
    } catch (err: any) {
      setDefenseStatus(err.message || 'Could not save defense.');
    } finally {
      setSavingDefense(false);
    }
  };

  const handleSubmitNewEssay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEssayText.trim() || !user) return;
    setSubmittingEssay(true);
    setEssayError('');
    try {
      const res = await fetch('/api/miniapp/submit-essay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: user.telegram_id,
          assignment_id: assignments[0]?.id,
          essay_text: newEssayText,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setEssayError(data.error || 'Could not evaluate essay.');
      } else {
        haptic('mastered');
        setNewEssayText('');
        setShowEssayComposer(false);
        setDefenseAnswers(['', '', '']);
        setDefenseStatus('Write at least 8 words for each answer.');
        await fetchUserData(user.telegram_id);
      }
    } catch (err: any) {
      setEssayError(err.message || 'Network error while evaluating essay.');
    } finally {
      setSubmittingEssay(false);
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newPrompt.trim() || !user) return;
    setCreatingAssignment(true);
    setAssignmentNotice('');
    try {
      const res = await fetch('/api/miniapp/homework', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tutor_id: user.telegram_id,
          title: newTitle,
          homework_type: newType,
          verification_mode: newMode,
          source_text_or_prompt: newPrompt,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setAssignmentNotice(data.error || 'Failed to publish assignment.');
      } else {
        haptic('good');
        setNewTitle('');
        setNewPrompt('');
        setAssignmentNotice(`Published "${data.assignment.title}" and generated verification questions.`);
        await fetchUserData(user.telegram_id);
      }
    } catch (err: any) {
      setAssignmentNotice(err.message || 'Failed to publish assignment.');
    } finally {
      setCreatingAssignment(false);
    }
  };

  if (loading) {
    return (
      <main className="app flex flex-col items-center justify-center min-h-screen">
        <div
          className="w-7 h-7 border-2 rounded-full animate-spin mb-3"
          style={{ borderColor: 'var(--accent)', borderTopColor: 'transparent' }}
        />
        <p className="sub">Loading Essay Field Notes…</p>
      </main>
    );
  }

  const reviewedCount = Math.max(0, sessionTotal - queueIds.length);
  const progressPct = sessionTotal ? (reviewedCount / sessionTotal) * 100 : 0;

  const filterDeck = flashcards.filter((c) => {
    if (filter === 'all') return true;
    const cat = c.category || (c.pos_or_grammar_tag?.toLowerCase().includes('structure') ? 'Structure' : 'Vocabulary');
    return cat === filter;
  });
  const masteredInFilter = filterDeck.filter((c) => (c.mastery_level || 0) >= 5).length;

  const vocabCards = flashcards.filter(
    (c) => (c.category || 'Vocabulary') === 'Vocabulary'
  );
  const structCards = flashcards.filter(
    (c) => (c.category || 'Vocabulary') === 'Structure'
  );

  return (
    <div className="min-h-screen">
      {/* Compact Top Bar */}
      <header className="max-w-[480px] mx-auto px-5 pt-4 flex items-center justify-between">
        <div>
          <span className="num text-[11px] uppercase tracking-widest text-[var(--muted)] block">
            Essay Field Notes
          </span>
          <p className="text-xs text-[var(--muted)]">
            {role === 'tutor' ? 'Instructor' : 'Student'} · {user?.first_name || 'Guest'}
          </p>
        </div>
        {!isRealTelegram && (
          <div
            className="flex items-center gap-1 p-1 rounded-xl border"
            style={{ background: 'var(--recess)', borderColor: 'var(--rule)' }}
          >
            <button
              onClick={() => {
                setDevTelegramId(12345678);
                setActiveTab('cards');
              }}
              className="px-2.5 py-1 text-xs rounded-lg"
              style={
                role === 'student'
                  ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                  : { color: 'var(--muted)' }
              }
            >
              Student
            </button>
            <button
              onClick={() => {
                setDevTelegramId(87654321);
                setActiveTab('tutor_roster');
              }}
              className="px-2.5 py-1 text-xs rounded-lg"
              style={
                role === 'tutor'
                  ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                  : { color: 'var(--muted)' }
              }
            >
              Instructor
            </button>
          </div>
        )}
      </header>

      <main className="app">
        {/* ================= STUDENT VIEWS ================= */}
        {role === 'student' && (
          <>
            {/* 1. CARDS TAB */}
            <section id="v-cards" hidden={activeTab !== 'cards'}>
              <h1 className="fn-h1">Today's cards</h1>
              <p className="sub">Say your answer aloud, then turn the card.</p>

              <div className="seg">
                <button aria-pressed={filter === 'all'} onClick={() => handleFilterChange('all')}>
                  All
                </button>
                <button aria-pressed={filter === 'Vocabulary'} onClick={() => handleFilterChange('Vocabulary')}>
                  Vocabulary
                </button>
                <button aria-pressed={filter === 'Structure'} onClick={() => handleFilterChange('Structure')}>
                  Structures
                </button>
              </div>

              <div className="meter">
                <span>{queueIds.length ? `${queueIds.length} to review` : 'Nothing left to review'}</span>
                <span className="num">
                  {reviewedCount} / {sessionTotal}
                </span>
              </div>
              <div className="track">
                <i style={{ width: `${progressPct}%` }} />
              </div>

              {!currentCard ? (
                <div id="done">
                  <div className="done">
                    <h2 className="fn-h2" style={{ marginTop: 0 }}>
                      Set complete
                    </h2>
                    <p className="sub">
                      {masteredInFilter} of {sessionTotal} cards mastered.{' '}
                      {sessionTotal === 0
                        ? 'Submit an essay in the Defense tab or Telegram chat to generate cards.'
                        : 'The rest come back for spaced review.'}
                    </p>
                  </div>
                  {sessionTotal > 0 && (
                    <button
                      className="primary"
                      onClick={() => buildDeckQueue(flashcards, filter, true)}
                    >
                      Practise this set again
                    </button>
                  )}
                </div>
              ) : (
                <div id="study">
                  <div className="stage">
                    <button
                      type="button"
                      className={`card ${isFlipped ? 'flipped' : ''}`}
                      onClick={() => {
                        setIsFlipped((f) => !f);
                        haptic('flip');
                      }}
                      aria-live="polite"
                    >
                      <span className="face front" aria-hidden={isFlipped}>
                        <span className="kind">{currentCard.category || 'Vocabulary'}</span>
                        <span className="term">
                          {currentCard.word_or_structure}
                          <small>{currentCard.pos_or_grammar_tag}</small>
                        </span>
                        <span className="hint">Tap to turn</span>
                      </span>
                      <span className="face back" aria-hidden={!isFlipped}>
                        <span className="kind">{currentCard.word_or_structure}</span>
                        <span className="meaning">{currentCard.definition}</span>
                        <span className="example">{currentCard.context_sentence}</span>
                        {currentCard.usage_note && <span className="note">{currentCard.usage_note}</span>}
                      </span>
                    </button>
                  </div>

                  <div className="rate">
                    <button disabled={!isFlipped} onClick={() => handleRateCard('again')}>
                      Again<span>later today</span>
                    </button>
                    <button disabled={!isFlipped} onClick={() => handleRateCard('good')}>
                      Good<span>in 3 days</span>
                    </button>
                    <button className="top" disabled={!isFlipped} onClick={() => handleRateCard('mastered')}>
                      Mastered<span>retire</span>
                    </button>
                  </div>
                  <button className="quiet" disabled={!undoStack.length} onClick={handleUndo}>
                    Undo last rating
                  </button>
                </div>
              )}
            </section>

            {/* 2. WRITING DEFENSE TAB */}
            <section id="v-writing" hidden={activeTab !== 'writing'}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h1 className="fn-h1">Writing defense</h1>
                  <p className="sub">Explain each marked choice in your essay as you would to your instructor.</p>
                </div>
                <button
                  type="button"
                  className="quiet shrink-0"
                  onClick={() => setShowEssayComposer((s) => !s)}
                >
                  {showEssayComposer ? 'Close' : '+ New essay'}
                </button>
              </div>

              {showEssayComposer && (
                <form
                  onSubmit={handleSubmitNewEssay}
                  className="mt-4 p-4 rounded-xl border space-y-3"
                  style={{ background: 'var(--recess)', borderColor: 'var(--rule)' }}
                >
                  <p className="text-sm font-medium">Submit an essay for AI analysis & spot-check cards</p>
                  <textarea
                    className="fn-textarea"
                    style={{ background: 'var(--ground)' }}
                    value={newEssayText}
                    onChange={(e) => setNewEssayText(e.target.value)}
                    placeholder="Paste your essay text here (or send a photo/text directly in Telegram chat)…"
                  />
                  {essayError && <p className="text-xs text-red-500">{essayError}</p>}
                  <button className="primary" disabled={submittingEssay || wordCount(newEssayText) < 15}>
                    {submittingEssay ? 'Analyzing essay with AI…' : 'Evaluate & extract flashcards'}
                  </button>
                </form>
              )}

              <p className="prompt">
                {assignments[0]?.source_text_or_prompt ||
                  'Some municipalities are closing historic city centres to private vehicles. To what extent do the benefits outweigh the risks?'}
              </p>

              <p className="essay">
                {renderAnnotatedEssay(
                  latestEssaySub?.essay_text ||
                    'Restricting private cars would make city centres considerably safer and cleaner. Admittedly, shop owners may fear losing customers who prefer to drive. However, streets that are pleasant to walk in tend to attract more visitors, not fewer. This suggests that the economic risk is smaller than it first appears.',
                  activeDefenseQuestions.map((q) => q.marked_phrase || '')
                )}
              </p>

              <h2 className="fn-h2">Your defense</h2>
              <form onSubmit={handleSaveDefense}>
                {activeDefenseQuestions.map((q, i) => {
                  const ans = defenseAnswers[i] || '';
                  return (
                    <div className="q" key={i}>
                      <label htmlFor={`a${i}`}>
                        <span className="num">{i + 1}</span>
                        <span>{q.question}</span>
                      </label>
                      <textarea
                        id={`a${i}`}
                        className="fn-textarea"
                        value={ans}
                        onChange={(e) => {
                          const next = [...defenseAnswers];
                          next[i] = e.target.value;
                          setDefenseAnswers(next);
                          setDefenseStatus('Write at least 8 words for each answer.');
                        }}
                        placeholder="I chose this because…"
                      />
                      <p className="count num">{wordCount(ans)} words</p>
                    </div>
                  );
                })}
                <p className="status" role="status">
                  {defenseStatus}
                </p>
                <button
                  className="primary"
                  disabled={
                    savingDefense ||
                    activeDefenseQuestions.some((_, i) => wordCount(defenseAnswers[i] || '') < 8)
                  }
                >
                  {savingDefense ? 'Verifying defense…' : 'Save defense'}
                </button>
              </form>
            </section>

            {/* 3. PROGRESS TAB */}
            <section id="v-progress" hidden={activeTab !== 'progress'}>
              <h1 className="fn-h1">Progress</h1>
              <p className="sub">Academic writing rubric and vocabulary retention from your submissions.</p>

              <h2 className="fn-h2">Overall score</h2>
              <p>
                <span className="big">{stats.overallScore}%</span>{' '}
                <span className="sub">
                  target <span className="num">{stats.targetScore}%</span>
                </span>
              </p>

              <div style={{ marginTop: '12px' }}>
                {[
                  ['Thesis & Argumentation', stats.rubric?.thesis_argumentation ?? 86],
                  ['Coherence & Cohesion', stats.rubric?.coherence_cohesion ?? 79],
                  ['Lexical Depth', stats.rubric?.lexical_depth ?? 89],
                  ['Grammar & Accuracy', stats.rubric?.grammar_accuracy ?? 85],
                ].map(([label, score]) => {
                  const sc = Number(score);
                  return (
                    <div className="row" key={String(label)}>
                      <div className="row-head">
                        <span>{label}</span>
                        <span className="num">{sc}%</span>
                      </div>
                      <div className="segments" role="img" aria-label={`${sc} percent`}>
                        {Array.from({ length: 10 }, (_, idx) => {
                          const fill = Math.max(0, Math.min(1, sc / 10 - idx)) * 100;
                          return <i key={idx} style={{ '--f': `${fill}%` } as React.CSSProperties} />;
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <h2 className="fn-h2">Card mastery</h2>
              {[
                ['Vocabulary', vocabCards],
                ['Structures', structCards],
              ].map(([label, list]) => {
                const arr = list as any[];
                const mastered = arr.filter((c) => (c.mastery_level || 0) >= 5).length;
                const pct = arr.length ? (mastered / arr.length) * 100 : 0;
                return (
                  <div className="row" key={String(label)}>
                    <div className="row-head">
                      <span>{label as string}</span>
                      <span className="num">
                        {mastered} / {arr.length}
                      </span>
                    </div>
                    <div className="track">
                      <i style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}

              <h2 className="fn-h2">Next step</h2>
              <p className="sub">{stats.feedbackSummary}</p>
            </section>
          </>
        )}

        {/* ================= INSTRUCTOR VIEWS ================= */}
        {role === 'tutor' && (
          <>
            {/* 1. ROSTER & ASSIGNMENTS */}
            <section id="v-tutor-roster" hidden={activeTab !== 'tutor_roster'}>
              <h1 className="fn-h1">Instructor desk</h1>
              <p className="sub">Invite students, publish prompts, and verify original authorship.</p>

              <h2 className="fn-h2">Student invite link</h2>
              <div
                className="p-4 rounded-xl border space-y-2.5"
                style={{ background: 'var(--recess)', borderColor: 'var(--rule)' }}
              >
                <p className="text-xs text-[var(--muted)]">
                  Students who open this Telegram link are automatically linked to your class roster:
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={inviteLink}
                    className="fn-input num text-xs"
                    style={{ background: 'var(--ground)' }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(inviteLink);
                      haptic('good');
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="px-4 py-2.5 rounded-xl text-xs font-medium shrink-0"
                    style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <h2 className="fn-h2">Assign essay or worksheet</h2>
              <form onSubmit={handleCreateAssignment} className="space-y-3">
                <div>
                  <label className="text-xs text-[var(--muted)] block mb-1">Assignment title</label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Unit 4: Ethics of Automated Grading"
                    className="fn-input"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-[var(--muted)] block mb-1">Format</label>
                    <select value={newType} onChange={(e) => setNewType(e.target.value)} className="fn-select">
                      <option value="essay_prompt">Essay prompt</option>
                      <option value="chart_photo">Data / chart</option>
                      <option value="reading_pdf">Reading worksheet</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-[var(--muted)] block mb-1">Verification</label>
                    <select value={newMode} onChange={(e) => setNewMode(e.target.value)} className="fn-select">
                      <option value="both">Quiz + Voice Defense</option>
                      <option value="quiz">Quiz only</option>
                      <option value="retell">Voice defense</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs text-[var(--muted)] block mb-1">Prompt or reading passage</label>
                  <textarea
                    required
                    value={newPrompt}
                    onChange={(e) => setNewPrompt(e.target.value)}
                    placeholder="Enter the essay prompt or assignment instructions…"
                    className="fn-textarea"
                  />
                </div>
                {assignmentNotice && <p className="text-xs text-[var(--muted)]">{assignmentNotice}</p>}
                <button className="primary" disabled={creatingAssignment}>
                  {creatingAssignment ? 'Generating questions & broadcasting…' : 'Publish & notify students'}
                </button>
              </form>

              <h2 className="fn-h2">Enrolled students ({students.length})</h2>
              {students.length === 0 ? (
                <p className="sub">No students linked yet. Share your invite link above.</p>
              ) : (
                <div>
                  {students.map((s) => (
                    <div className="row" key={s.student_id}>
                      <div className="row-head" style={{ marginBottom: 0, alignItems: 'center' }}>
                        <div>
                          <p className="font-medium">{s.users?.first_name || 'Student'}</p>
                          <p className="text-xs text-[var(--muted)]">@{s.users?.username || 'student'}</p>
                        </div>
                        <span
                          className="num text-xs px-2.5 py-1 rounded-full"
                          style={{ background: 'var(--recess)', color: 'var(--ink)' }}
                        >
                          {s.latest_score ? `${s.latest_score}%` : 'Active'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 2. INSTRUCTOR SUBMISSIONS TAB */}
            <section id="v-tutor-submissions" hidden={activeTab !== 'writing'}>
              <h1 className="fn-h1">Submissions</h1>
              <p className="sub">AI authorship spot-checks, written defenses, and voice notes.</p>

              {submissions.length === 0 ? (
                <div className="done">
                  <h2 className="fn-h2" style={{ marginTop: 0 }}>
                    No submissions yet
                  </h2>
                  <p className="sub">Once students submit essays or voice defenses, reports appear here.</p>
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  {submissions.map((sub) => (
                    <article
                      key={sub.id}
                      className="p-4 rounded-xl border space-y-2.5"
                      style={{ background: 'var(--recess)', borderColor: 'var(--rule)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium text-sm">{sub.users?.first_name || 'Student'}</p>
                          <p className="text-xs text-[var(--muted)]">{sub.assignments?.title || 'Essay Assignment'}</p>
                        </div>
                        <span
                          className="num text-xs px-2.5 py-1 rounded-full font-medium"
                          style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                        >
                          {Math.round(sub.readiness_score || 0)}%
                        </span>
                      </div>

                      {sub.essay_text && (
                        <p className="text-xs text-[var(--muted)] line-clamp-3">{sub.essay_text}</p>
                      )}

                      {sub.voice_transcript && (
                        <p className="text-xs italic">Voice transcript: “{sub.voice_transcript}”</p>
                      )}

                      {sub.ai_evaluation?.feedback_summary && (
                        <p className="text-xs pt-2 border-t" style={{ borderColor: 'var(--rule)' }}>
                          {sub.ai_evaluation.feedback_summary}
                        </p>
                      )}

                      {sub.ai_evaluation?.authorship_confidence !== undefined && (
                        <p className="num text-[11px] text-[var(--muted)]">
                          Authorship confidence: {sub.ai_evaluation.authorship_confidence}% · Spot-checks:{' '}
                          {sub.extracted_spot_checks?.length || 0}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* 3. INSTRUCTOR ANALYTICS TAB */}
            <section id="v-tutor-analytics" hidden={activeTab !== 'progress'}>
              <h1 className="fn-h1">Class analytics</h1>
              <p className="sub">Aggregate performance across active writing assignments.</p>

              <h2 className="fn-h2">Class average</h2>
              <p>
                <span className="big">{classStats.avgScore}%</span>{' '}
                <span className="sub">
                  across <span className="num">{classStats.totalSubmissions}</span> submission(s)
                </span>
              </p>

              <div style={{ marginTop: '12px' }}>
                {[
                  ['Thesis & Argumentation', 86],
                  ['Coherence & Cohesion', 79],
                  ['Lexical Depth', 89],
                  ['Grammar & Accuracy', 85],
                ].map(([label, score]) => {
                  const sc = Number(score);
                  return (
                    <div className="row" key={String(label)}>
                      <div className="row-head">
                        <span>{label}</span>
                        <span className="num">{sc}%</span>
                      </div>
                      <div className="segments">
                        {Array.from({ length: 10 }, (_, idx) => {
                          const fill = Math.max(0, Math.min(1, sc / 10 - idx)) * 100;
                          return <i key={idx} style={{ '--f': `${fill}%` } as React.CSSProperties} />;
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <h2 className="fn-h2">Active assignments ({assignments.length})</h2>
              {assignments.map((a) => (
                <div className="row" key={a.id}>
                  <div className="row-head" style={{ marginBottom: 0 }}>
                    <span className="font-medium text-sm">{a.title}</span>
                    <span className="num text-xs text-[var(--muted)]">{a.verification_mode}</span>
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className="fn-nav" aria-label="Sections">
        <div className="fn-nav-inner">
          {role === 'student' ? (
            <>
              <button
                aria-current={activeTab === 'cards' ? 'page' : undefined}
                onClick={() => setActiveTab('cards')}
              >
                Cards
              </button>
              <button
                aria-current={activeTab === 'writing' ? 'page' : undefined}
                onClick={() => setActiveTab('writing')}
              >
                Defense
              </button>
              <button
                aria-current={activeTab === 'progress' ? 'page' : undefined}
                onClick={() => setActiveTab('progress')}
              >
                Progress
              </button>
            </>
          ) : (
            <>
              <button
                aria-current={activeTab === 'tutor_roster' ? 'page' : undefined}
                onClick={() => setActiveTab('tutor_roster')}
              >
                Roster
              </button>
              <button
                aria-current={activeTab === 'writing' ? 'page' : undefined}
                onClick={() => setActiveTab('writing')}
              >
                Submissions
              </button>
              <button
                aria-current={activeTab === 'progress' ? 'page' : undefined}
                onClick={() => setActiveTab('progress')}
              >
                Analytics
              </button>
            </>
          )}
        </div>
      </nav>
    </div>
  );
}
